import { EventEmitter } from 'node:events';
import type {
  DroidEvent,
  DroidEventHandlers,
  DroidExecOptions,
  MessageEvent,
  CompletionEvent,
  AutonomyLevel,
} from './types';
import { DroidClient, DroidProcess } from './client';
import { createUserMessage } from './parser';

/**
 * Session state
 */
export type SessionState = 'idle' | 'processing' | 'waiting' | 'closed';

/**
 * Session events
 */
export interface SessionEvents {
  stateChange: [SessionState, SessionState];
  message: [MessageEvent];
  event: [DroidEvent];
  completion: [CompletionEvent];
  error: [Error];
  close: [];
}

/**
 * Options for creating a session
 */
export interface SessionOptions {
  /** Working directory for the session */
  cwd?: string;

  /** Autonomy level */
  auto?: AutonomyLevel;

  /** Model to use */
  model?: string;

  /** Initial prompt to start the session */
  initialPrompt?: string;

  /** Event handlers */
  handlers?: DroidEventHandlers;

  /** Timeout for each turn in milliseconds */
  turnTimeout?: number;
}

/**
 * DroidSession - Manages a multi-turn conversation with droid exec
 *
 * @example
 * ```typescript
 * const client = new DroidClient();
 * const session = new DroidSession(client, {
 *   cwd: '/path/to/repo',
 *   auto: 'low',
 * });
 *
 * await session.start();
 *
 * // First turn
 * const response1 = await session.send('What files are in this project?');
 * console.log(response1);
 *
 * // Follow-up turn
 * const response2 = await session.send('Show me the package.json');
 * console.log(response2);
 *
 * await session.close();
 * ```
 */
export class DroidSession extends EventEmitter {
  private client: DroidClient;
  private options: SessionOptions;
  private process: DroidProcess | null = null;
  private _state: SessionState = 'idle';
  private _sessionId: string | null = null;
  private messageHistory: MessageEvent[] = [];
  private pendingResolve: ((value: string) => void) | null = null;
  private pendingReject: ((reason: Error) => void) | null = null;

  constructor(client: DroidClient, options: SessionOptions = {}) {
    super();
    this.client = client;
    this.options = options;
  }

  /**
   * Current session state
   */
  get state(): SessionState {
    return this._state;
  }

  /**
   * Session ID (available after start)
   */
  get sessionId(): string | null {
    return this._sessionId;
  }

  /**
   * Message history for this session
   */
  get messages(): readonly MessageEvent[] {
    return this.messageHistory;
  }

  /**
   * Start the session
   * If initialPrompt is provided, sends it immediately
   */
  async start(): Promise<string | void> {
    if (this._state !== 'idle') {
      throw new Error(`Cannot start session in state: ${this._state}`);
    }

    this.setState('processing');

    const execOptions: DroidExecOptions = {
      prompt: this.options.initialPrompt ?? '',
      cwd: this.options.cwd,
      auto: this.options.auto,
      model: this.options.model,
      inputFormat: 'stream-jsonrpc',
      outputFormat: 'stream-jsonrpc',
      timeout: this.options.turnTimeout ?? 300000,
    };

    this.process = this.client.spawn(execOptions, {
      ...this.options.handlers,
      onRawEvent: (event) => {
        this.handleEvent(event);
        this.options.handlers?.onRawEvent?.(event);
      },
    });

    // Wait for system event to get session ID
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Session start timeout'));
      }, 30000);

      const checkSessionId = () => {
        if (this.process?.sessionId) {
          this._sessionId = this.process.sessionId;
          clearTimeout(timeout);

          if (this.options.initialPrompt) {
            this.setState('processing');
            // Wait for initial response
            this.waitForCompletion().then(resolve).catch(reject);
          } else {
            this.setState('waiting');
            resolve();
          }
        } else {
          setTimeout(checkSessionId, 50);
        }
      };

      checkSessionId();

      this.process?.events.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }

  /**
   * Send a message and wait for response
   *
   * @param message - The message to send
   * @returns The assistant's response
   */
  async send(message: string): Promise<string> {
    if (this._state === 'idle') {
      // Auto-start with this message as initial prompt
      this.options.initialPrompt = message;
      const response = await this.start();
      return response as string;
    }

    if (this._state !== 'waiting') {
      throw new Error(`Cannot send message in state: ${this._state}`);
    }

    if (!this.process) {
      throw new Error('Session not started');
    }

    // Record user message
    const userMessage: MessageEvent = {
      type: 'message',
      role: 'user',
      content: message,
    };
    this.messageHistory.push(userMessage);
    this.emit('message', userMessage);

    // Send to process
    this.setState('processing');
    this.process.send(createUserMessage(message));

    return this.waitForCompletion();
  }

  /**
   * Send a message without waiting for response
   * Useful for fire-and-forget operations
   */
  sendAsync(message: string): void {
    if (!this.process || this._state !== 'waiting') {
      throw new Error('Session not ready for messages');
    }

    const userMessage: MessageEvent = {
      type: 'message',
      role: 'user',
      content: message,
    };
    this.messageHistory.push(userMessage);
    this.emit('message', userMessage);

    this.setState('processing');
    this.process.send(createUserMessage(message));
  }

  /**
   * Close the session
   */
  async close(): Promise<void> {
    if (this._state === 'closed') return;

    this.setState('closed');
    this.process?.kill();
    this.process = null;

    // Reject any pending promise
    if (this.pendingReject) {
      this.pendingReject(new Error('Session closed'));
      this.pendingResolve = null;
      this.pendingReject = null;
    }

    this.emit('close');
  }

  /**
   * Wait for the current operation to complete
   */
  private waitForCompletion(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.pendingResolve = resolve;
      this.pendingReject = reject;

      // Set timeout
      const timeout = setTimeout(() => {
        this.pendingResolve = null;
        this.pendingReject = null;
        reject(new Error('Response timeout'));
      }, this.options.turnTimeout ?? 300000);

      // Store timeout ref to clear on completion
      const originalResolve = this.pendingResolve;
      this.pendingResolve = (value: string) => {
        clearTimeout(timeout);
        originalResolve(value);
      };
    });
  }

  /**
   * Handle incoming events
   */
  private handleEvent(event: DroidEvent): void {
    this.emit('event', event);

    switch (event.type) {
      case 'system':
        this._sessionId = event.sessionId;
        break;

      case 'message':
        if (event.role === 'assistant') {
          this.messageHistory.push(event);
          this.emit('message', event);
        }
        break;

      case 'completion':
        this.emit('completion', event);
        this.setState('waiting');

        if (this.pendingResolve) {
          this.pendingResolve(event.finalText);
          this.pendingResolve = null;
          this.pendingReject = null;
        }
        break;

      case 'error':
        const error = new Error(event.message);
        this.emit('error', error);

        if (this.pendingReject) {
          this.pendingReject(error);
          this.pendingResolve = null;
          this.pendingReject = null;
        }
        break;
    }
  }

  /**
   * Update session state and emit event
   */
  private setState(newState: SessionState): void {
    const oldState = this._state;
    this._state = newState;
    this.emit('stateChange', newState, oldState);
  }
}

/**
 * Helper to create and start a session in one call
 */
export async function createSession(
  client: DroidClient,
  options: SessionOptions
): Promise<DroidSession> {
  const session = new DroidSession(client, options);
  await session.start();
  return session;
}
