import { spawn, ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type {
  DroidExecOptions,
  DroidExecResult,
  DroidEvent,
  DroidEventHandlers,
} from './types';
import { DroidEventParser } from './parser';

/**
 * Configuration for the DroidClient
 */
export interface DroidClientConfig {
  /** Path to the droid CLI binary (default: 'droid') */
  binaryPath?: string;

  /** Default working directory for all exec calls */
  defaultCwd?: string;

  /** Default timeout in milliseconds (default: 300000 - 5 minutes) */
  defaultTimeout?: number;

  /** Environment variables to merge with process.env */
  env?: Record<string, string>;
}

/**
 * Events emitted by DroidClient
 */
export interface DroidClientEvents {
  event: [DroidEvent];
  stdout: [string];
  stderr: [string];
  exit: [number | null, NodeJS.Signals | null];
  error: [Error];
}

/**
 * Running droid process handle
 */
export interface DroidProcess {
  /** The underlying child process */
  process: ChildProcess;

  /** Session ID (available after system event) */
  sessionId?: string;

  /** Promise that resolves when process completes */
  completion: Promise<DroidExecResult>;

  /** Send a message to stdin (for multi-turn sessions) */
  send: (message: string) => void;

  /** Kill the process */
  kill: (signal?: NodeJS.Signals) => void;

  /** Event emitter for process events */
  events: EventEmitter;
}

/**
 * DroidClient - Main interface for interacting with Factory.ai's droid exec
 *
 * @example
 * ```typescript
 * const client = new DroidClient();
 *
 * // Simple one-shot execution
 * const result = await client.exec({
 *   prompt: 'Analyze the code structure',
 *   cwd: '/path/to/repo',
 * });
 *
 * // Streaming execution with event handlers
 * const result = await client.exec({
 *   prompt: 'Refactor the authentication module',
 *   auto: 'low',
 *   outputFormat: 'stream-json',
 * }, {
 *   onToolCall: (event) => console.log('Tool:', event.toolName),
 *   onMessage: (event) => console.log('Message:', event.content),
 * });
 * ```
 */
export class DroidClient {
  private config: Required<DroidClientConfig>;

  constructor(config: DroidClientConfig = {}) {
    this.config = {
      binaryPath: config.binaryPath ?? 'droid',
      defaultCwd: config.defaultCwd ?? process.cwd(),
      defaultTimeout: config.defaultTimeout ?? 300000,
      env: config.env ?? {},
    };
  }

  /**
   * Execute a droid command and wait for completion
   *
   * @param options - Execution options
   * @param handlers - Optional event handlers for streaming output
   * @returns Promise resolving to the execution result
   */
  async exec(
    options: DroidExecOptions,
    handlers?: DroidEventHandlers
  ): Promise<DroidExecResult> {
    const proc = this.spawn(options, handlers);
    return proc.completion;
  }

  /**
   * Spawn a droid process without waiting for completion
   * Useful for long-running operations or multi-turn sessions
   *
   * @param options - Execution options
   * @param handlers - Optional event handlers for streaming output
   * @returns DroidProcess handle
   */
  spawn(
    options: DroidExecOptions,
    handlers?: DroidEventHandlers
  ): DroidProcess {
    const args = this.buildArgs(options);
    const cwd = options.cwd ?? this.config.defaultCwd;

    const childProcess = spawn(this.config.binaryPath, args, {
      cwd,
      env: {
        ...process.env,
        ...this.config.env,
        ...options.env,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const events = new EventEmitter();
    const parser = new DroidEventParser();

    let sessionId: string | undefined;
    let finalResult: DroidExecResult | undefined;
    let stdoutBuffer = '';
    let stderrBuffer = '';

    // Handle stdout
    childProcess.stdout?.on('data', (data: Buffer) => {
      const chunk = data.toString();
      stdoutBuffer += chunk;
      events.emit('stdout', chunk);

      // Parse events from the stream
      const parsedEvents = parser.parseChunk(chunk);
      for (const event of parsedEvents) {
        events.emit('event', event);
        this.dispatchEvent(event, handlers);

        // Capture session ID from system event
        if (event.type === 'system') {
          sessionId = event.sessionId;
        }

        // Capture completion result
        if (event.type === 'completion') {
          finalResult = {
            success: event.success,
            result: event.finalText,
            sessionId: event.sessionId,
            model: '',
          };
        }
      }
    });

    // Handle stderr
    childProcess.stderr?.on('data', (data: Buffer) => {
      const chunk = data.toString();
      stderrBuffer += chunk;
      events.emit('stderr', chunk);
    });

    // Create completion promise
    const completion = new Promise<DroidExecResult>((resolve, reject) => {
      const timeout = options.timeout ?? this.config.defaultTimeout;
      let timeoutId: NodeJS.Timeout | undefined;

      if (timeout > 0) {
        timeoutId = setTimeout(() => {
          childProcess.kill('SIGTERM');
          reject(new Error(`Droid exec timed out after ${timeout}ms`));
        }, timeout);
      }

      childProcess.on('exit', (code, signal) => {
        if (timeoutId) clearTimeout(timeoutId);
        events.emit('exit', code, signal);

        if (finalResult) {
          resolve(finalResult);
        } else if (code === 0) {
          // Try to parse JSON result from stdout
          const result = this.parseJsonResult(stdoutBuffer);
          if (result) {
            resolve(result);
          } else {
            resolve({
              success: true,
              result: stdoutBuffer.trim(),
              sessionId: sessionId ?? '',
              model: '',
            });
          }
        } else {
          resolve({
            success: false,
            error: stderrBuffer.trim() || `Process exited with code ${code}`,
            sessionId: sessionId ?? '',
            model: '',
          });
        }
      });

      childProcess.on('error', (err) => {
        if (timeoutId) clearTimeout(timeoutId);
        events.emit('error', err);
        reject(err);
      });
    });

    return {
      process: childProcess,
      get sessionId() {
        return sessionId;
      },
      completion,
      send: (message: string) => {
        childProcess.stdin?.write(message + '\n');
      },
      kill: (signal?: NodeJS.Signals) => {
        childProcess.kill(signal ?? 'SIGTERM');
      },
      events,
    };
  }

  /**
   * Create a multi-turn session using JSON-RPC protocol
   *
   * @param options - Base execution options (prompt is optional for sessions)
   * @returns DroidSession handle for multi-turn interaction
   */
  createSession(
    options: Omit<DroidExecOptions, 'prompt'> & { prompt?: string }
  ): DroidProcess {
    return this.spawn({
      ...options,
      prompt: options.prompt ?? '',
      inputFormat: 'stream-jsonrpc',
      outputFormat: 'stream-jsonrpc',
    });
  }

  /**
   * List available tools
   *
   * @param cwd - Working directory context
   * @returns Array of tool names
   */
  async listTools(cwd?: string): Promise<string[]> {
    const result = await this.execRaw(['exec', '--list-tools'], cwd);
    return result
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }

  /**
   * Execute raw droid command with arguments
   *
   * @param args - Command arguments
   * @param cwd - Working directory
   * @returns stdout output
   */
  private execRaw(args: string[], cwd?: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(this.config.binaryPath, args, {
        cwd: cwd ?? this.config.defaultCwd,
        env: { ...process.env, ...this.config.env },
      });

      let stdout = '';
      let stderr = '';

      proc.stdout?.on('data', (data) => {
        stdout += data.toString();
      });
      proc.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('exit', (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          reject(new Error(stderr || `Command failed with code ${code}`));
        }
      });

      proc.on('error', reject);
    });
  }

  /**
   * Build command line arguments from options
   */
  private buildArgs(options: DroidExecOptions): string[] {
    const args: string[] = ['exec'];

    // Output format
    if (options.outputFormat) {
      args.push('-o', options.outputFormat);
    }

    // Input format
    if (options.inputFormat) {
      args.push('--input-format', options.inputFormat);
    }

    // Autonomy level
    if (options.auto) {
      args.push('--auto', options.auto);
    }

    // Model selection
    if (options.model) {
      args.push('-m', options.model);
    }

    // Reasoning effort
    if (options.reasoningEffort) {
      args.push('-r', options.reasoningEffort);
    }

    // Session ID
    if (options.sessionId) {
      args.push('-s', options.sessionId);
    }

    // Enabled tools
    if (options.enabledTools?.length) {
      args.push('--enabled-tools', options.enabledTools.join(','));
    }

    // Disabled tools
    if (options.disabledTools?.length) {
      args.push('--disabled-tools', options.disabledTools.join(','));
    }

    // Prompt file
    if (options.promptFile) {
      args.push('-f', options.promptFile);
    }

    // Skip permissions (dangerous)
    if (options.skipPermissionsUnsafe) {
      args.push('--skip-permissions-unsafe');
    }

    // Working directory (if different from spawn cwd)
    if (options.cwd) {
      args.push('--cwd', options.cwd);
    }

    // Prompt (must be last)
    if (options.prompt && !options.promptFile) {
      args.push(options.prompt);
    }

    return args;
  }

  /**
   * Dispatch event to appropriate handler
   */
  private dispatchEvent(
    event: DroidEvent,
    handlers?: DroidEventHandlers
  ): void {
    if (!handlers) return;

    // Call raw event handler
    handlers.onRawEvent?.(event);

    // Call specific handler
    switch (event.type) {
      case 'system':
        handlers.onSystem?.(event);
        break;
      case 'message':
        handlers.onMessage?.(event);
        break;
      case 'tool_call':
        handlers.onToolCall?.(event);
        break;
      case 'tool_result':
        handlers.onToolResult?.(event);
        break;
      case 'completion':
        handlers.onCompletion?.(event);
        break;
      case 'thinking':
        handlers.onThinking?.(event);
        break;
      case 'error':
        handlers.onError?.(event);
        break;
      case 'progress':
        handlers.onProgress?.(event);
        break;
    }
  }

  /**
   * Try to parse JSON result from stdout
   */
  private parseJsonResult(stdout: string): DroidExecResult | null {
    try {
      const trimmed = stdout.trim();
      // Try to find JSON object in output
      const jsonMatch = trimmed.match(/\{[\s\S]*\}$/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if ('success' in parsed || 'result' in parsed) {
          return {
            success: parsed.success ?? true,
            result: parsed.result ?? parsed.content,
            error: parsed.error,
            sessionId: parsed.sessionId ?? '',
            model: parsed.model ?? '',
          };
        }
      }
    } catch {
      // Not JSON, return null
    }
    return null;
  }
}
