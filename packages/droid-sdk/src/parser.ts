import type {
  DroidEvent,
  SystemEvent,
  ToolCallEvent,
  ToolResultEvent,
  CompletionEvent,
  JsonRpcRequest,
  JsonRpcResponse,
  JsonRpcNotification,
} from './types';

/**
 * Parser for droid exec streaming output
 *
 * Handles multiple formats:
 * - JSONL (stream-json format)
 * - JSON-RPC (stream-jsonrpc format)
 * - Debug format
 */
export class DroidEventParser {
  private buffer = '';
  private format: 'jsonl' | 'jsonrpc' | 'debug' | 'unknown' = 'unknown';

  /**
   * Parse a chunk of data and return any complete events
   *
   * @param chunk - Raw string data from stdout
   * @returns Array of parsed events
   */
  parseChunk(chunk: string): DroidEvent[] {
    this.buffer += chunk;
    const events: DroidEvent[] = [];

    // Try to detect format from first line
    if (this.format === 'unknown') {
      this.detectFormat();
    }

    // Process complete lines
    const lines = this.buffer.split('\n');
    // Keep incomplete last line in buffer
    this.buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const event = this.parseLine(trimmed);
      if (event) {
        events.push(event);
      }
    }

    return events;
  }

  /**
   * Flush any remaining data in the buffer
   *
   * @returns Array of any remaining events
   */
  flush(): DroidEvent[] {
    if (!this.buffer.trim()) {
      return [];
    }

    const event = this.parseLine(this.buffer.trim());
    this.buffer = '';
    return event ? [event] : [];
  }

  /**
   * Reset the parser state
   */
  reset(): void {
    this.buffer = '';
    this.format = 'unknown';
  }

  /**
   * Detect the output format from buffer content
   */
  private detectFormat(): void {
    const firstLine = this.buffer.split('\n')[0]?.trim();
    if (!firstLine) return;

    try {
      const parsed = JSON.parse(firstLine);
      if ('jsonrpc' in parsed) {
        this.format = 'jsonrpc';
      } else if ('type' in parsed) {
        this.format = 'jsonl';
      }
    } catch {
      // Might be debug format or plain text
      if (firstLine.startsWith('[') || firstLine.includes('DEBUG')) {
        this.format = 'debug';
      }
    }
  }

  /**
   * Parse a single line of output
   */
  private parseLine(line: string): DroidEvent | null {
    // Try JSON parsing first
    try {
      const parsed = JSON.parse(line);

      // JSON-RPC format
      if ('jsonrpc' in parsed) {
        return this.parseJsonRpc(parsed);
      }

      // Direct event format (JSONL)
      if ('type' in parsed) {
        return this.normalizeEvent(parsed);
      }

      // Unknown JSON structure
      return null;
    } catch {
      // Not JSON, try debug format
      return this.parseDebugLine(line);
    }
  }

  /**
   * Parse JSON-RPC message
   */
  private parseJsonRpc(
    message: JsonRpcResponse | JsonRpcNotification
  ): DroidEvent | null {
    // Handle notification (no id)
    if (!('id' in message) && 'method' in message) {
      const notification = message as JsonRpcNotification;
      return this.notificationToEvent(notification);
    }

    // Handle response
    const response = message as JsonRpcResponse;
    if (response.error) {
      return {
        type: 'error',
        message: response.error.message,
        code: String(response.error.code),
      };
    }

    // Convert result to event if possible
    if (response.result && typeof response.result === 'object') {
      const result = response.result as Record<string, unknown>;
      if ('type' in result) {
        return this.normalizeEvent(result);
      }
    }

    return null;
  }

  /**
   * Convert JSON-RPC notification to event
   */
  private notificationToEvent(
    notification: JsonRpcNotification
  ): DroidEvent | null {
    const params = notification.params ?? {};

    switch (notification.method) {
      case 'system':
        return {
          type: 'system',
          sessionId: (params.sessionId as string) ?? '',
          model: (params.model as string) ?? '',
          tools: (params.tools as string[]) ?? [],
        };

      case 'message':
        return {
          type: 'message',
          role: (params.role as 'user' | 'assistant') ?? 'assistant',
          content: (params.content as string) ?? '',
        };

      case 'tool_call':
        return {
          type: 'tool_call',
          toolName: (params.toolName as string) ?? (params.name as string) ?? '',
          toolCallId: (params.toolCallId as string) ?? (params.id as string) ?? '',
          input: (params.input as Record<string, unknown>) ?? {},
        };

      case 'tool_result':
        return {
          type: 'tool_result',
          toolCallId: (params.toolCallId as string) ?? (params.id as string) ?? '',
          output: (params.output as string) ?? '',
          isError: (params.isError as boolean) ?? false,
        };

      case 'completion':
        return {
          type: 'completion',
          finalText: (params.finalText as string) ?? (params.text as string) ?? '',
          sessionId: (params.sessionId as string) ?? '',
          success: (params.success as boolean) ?? true,
        };

      case 'thinking':
        return {
          type: 'thinking',
          content: (params.content as string) ?? '',
        };

      case 'error':
        return {
          type: 'error',
          message: (params.message as string) ?? '',
          code: params.code as string | undefined,
        };

      case 'progress':
        return {
          type: 'progress',
          message: (params.message as string) ?? '',
          percent: params.percent as number | undefined,
        };

      default:
        return null;
    }
  }

  /**
   * Parse debug format line
   * Debug format typically includes timestamps and prefixes like:
   * [2024-01-15T10:30:00Z] [TOOL_CALL] Read { path: "..." }
   */
  private parseDebugLine(line: string): DroidEvent | null {
    // Match timestamp pattern
    const timestampMatch = line.match(/^\[([^\]]+)\]\s*/);
    const timestamp = timestampMatch?.[1];
    const content = timestampMatch
      ? line.slice(timestampMatch[0].length)
      : line;

    // Match event type in brackets
    const typeMatch = content.match(/^\[([A-Z_]+)\]\s*/);
    if (!typeMatch) {
      // Plain text message
      if (content.trim()) {
        return {
          type: 'message',
          role: 'assistant',
          content: content.trim(),
          timestamp,
        };
      }
      return null;
    }

    const eventType = typeMatch[1];
    const payload = content.slice(typeMatch[0].length);

    switch (eventType) {
      case 'SYSTEM':
      case 'INIT':
        return this.parseDebugSystem(payload, timestamp);

      case 'MESSAGE':
      case 'ASSISTANT':
        return {
          type: 'message',
          role: 'assistant',
          content: payload.trim(),
          timestamp,
        };

      case 'USER':
        return {
          type: 'message',
          role: 'user',
          content: payload.trim(),
          timestamp,
        };

      case 'TOOL_CALL':
      case 'TOOL':
        return this.parseDebugToolCall(payload, timestamp);

      case 'TOOL_RESULT':
      case 'RESULT':
        return this.parseDebugToolResult(payload, timestamp);

      case 'THINKING':
      case 'REASONING':
        return {
          type: 'thinking',
          content: payload.trim(),
          timestamp,
        };

      case 'COMPLETION':
      case 'DONE':
        return this.parseDebugCompletion(payload, timestamp);

      case 'ERROR':
        return {
          type: 'error',
          message: payload.trim(),
          timestamp,
        };

      case 'PROGRESS':
        return {
          type: 'progress',
          message: payload.trim(),
          timestamp,
        };

      default:
        return null;
    }
  }

  /**
   * Parse debug format system event
   */
  private parseDebugSystem(
    payload: string,
    timestamp?: string
  ): SystemEvent | null {
    try {
      // Try to extract JSON from payload
      const jsonMatch = payload.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]);
        return {
          type: 'system',
          sessionId: data.sessionId ?? '',
          model: data.model ?? '',
          tools: data.tools ?? [],
          timestamp,
        };
      }
    } catch {
      // Ignore parse errors
    }

    // Extract session ID from text
    const sessionMatch = payload.match(/session[:\s]+([a-zA-Z0-9-]+)/i);
    return {
      type: 'system',
      sessionId: sessionMatch?.[1] ?? '',
      model: '',
      tools: [],
      timestamp,
    };
  }

  /**
   * Parse debug format tool call
   */
  private parseDebugToolCall(
    payload: string,
    timestamp?: string
  ): ToolCallEvent | null {
    // Try to parse as: ToolName { input }
    const match = payload.match(/^(\w+)\s*(\{[\s\S]*\})?/);
    if (!match) return null;

    const toolName = match[1] ?? '';
    let input: Record<string, unknown> = {};

    if (match[2]) {
      try {
        input = JSON.parse(match[2]);
      } catch {
        // Use raw string if not valid JSON
        input = { raw: match[2] };
      }
    }

    return {
      type: 'tool_call',
      toolName,
      toolCallId: `call_${Date.now()}`,
      input,
      timestamp,
    };
  }

  /**
   * Parse debug format tool result
   */
  private parseDebugToolResult(
    payload: string,
    timestamp?: string
  ): ToolResultEvent {
    return {
      type: 'tool_result',
      toolCallId: '',
      output: payload.trim(),
      timestamp,
    };
  }

  /**
   * Parse debug format completion
   */
  private parseDebugCompletion(
    payload: string,
    timestamp?: string
  ): CompletionEvent {
    try {
      const jsonMatch = payload.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]);
        return {
          type: 'completion',
          finalText: data.finalText ?? data.text ?? '',
          sessionId: data.sessionId ?? '',
          success: data.success ?? true,
          timestamp,
        };
      }
    } catch {
      // Ignore parse errors
    }

    return {
      type: 'completion',
      finalText: payload.trim(),
      sessionId: '',
      success: true,
      timestamp,
    };
  }

  /**
   * Normalize event structure to ensure all required fields
   */
  private normalizeEvent(event: Record<string, unknown>): DroidEvent | null {
    const type = event.type as string;

    switch (type) {
      case 'system':
        return {
          type: 'system',
          sessionId: (event.sessionId as string) ?? '',
          model: (event.model as string) ?? '',
          tools: (event.tools as string[]) ?? [],
          timestamp: event.timestamp as string | undefined,
        };

      case 'message':
        return {
          type: 'message',
          role: (event.role as 'user' | 'assistant') ?? 'assistant',
          content: (event.content as string) ?? '',
          timestamp: event.timestamp as string | undefined,
        };

      case 'tool_call':
        return {
          type: 'tool_call',
          toolName: (event.toolName as string) ?? (event.name as string) ?? '',
          toolCallId: (event.toolCallId as string) ?? (event.id as string) ?? '',
          input: (event.input as Record<string, unknown>) ?? {},
          timestamp: event.timestamp as string | undefined,
        };

      case 'tool_result':
        return {
          type: 'tool_result',
          toolCallId: (event.toolCallId as string) ?? (event.id as string) ?? '',
          output: (event.output as string) ?? '',
          isError: (event.isError as boolean) ?? false,
          timestamp: event.timestamp as string | undefined,
        };

      case 'completion':
        return {
          type: 'completion',
          finalText: (event.finalText as string) ?? '',
          sessionId: (event.sessionId as string) ?? '',
          success: (event.success as boolean) ?? true,
          timestamp: event.timestamp as string | undefined,
        };

      case 'thinking':
        return {
          type: 'thinking',
          content: (event.content as string) ?? '',
          timestamp: event.timestamp as string | undefined,
        };

      case 'error':
        return {
          type: 'error',
          message: (event.message as string) ?? '',
          code: event.code as string | undefined,
          timestamp: event.timestamp as string | undefined,
        };

      case 'progress':
        return {
          type: 'progress',
          message: (event.message as string) ?? '',
          percent: event.percent as number | undefined,
          timestamp: event.timestamp as string | undefined,
        };

      default:
        return null;
    }
  }
}

/**
 * Create JSON-RPC request message
 */
export function createJsonRpcRequest(
  method: string,
  params?: Record<string, unknown>,
  id?: string | number
): string {
  const request: JsonRpcRequest = {
    jsonrpc: '2.0',
    id: id ?? Date.now(),
    method,
    params,
  };
  return JSON.stringify(request);
}

/**
 * Create JSON-RPC notification (no response expected)
 */
export function createJsonRpcNotification(
  method: string,
  params?: Record<string, unknown>
): string {
  const notification: JsonRpcNotification = {
    jsonrpc: '2.0',
    method,
    params,
  };
  return JSON.stringify(notification);
}

/**
 * Create a user message for multi-turn sessions
 */
export function createUserMessage(content: string): string {
  return createJsonRpcNotification('message', {
    role: 'user',
    content,
  });
}
