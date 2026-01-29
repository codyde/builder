/**
 * Factory.ai Droid SDK
 *
 * A TypeScript SDK for programmatic interaction with Factory.ai's droid exec command.
 *
 * @packageDocumentation
 * @example
 * ```typescript
 * import { DroidClient } from '@anthropic/droid-sdk';
 *
 * const client = new DroidClient();
 *
 * // Simple one-shot execution
 * const result = await client.exec({
 *   prompt: 'Analyze the code structure',
 *   cwd: '/path/to/repo',
 * });
 *
 * console.log(result.result);
 * ```
 */

// Main client
export { DroidClient } from './client';
export type { DroidClientConfig, DroidProcess } from './client';

// Session management
export { DroidSession, createSession } from './session';
export type { SessionOptions, SessionState, SessionEvents } from './session';

// Event parser
export {
  DroidEventParser,
  createJsonRpcRequest,
  createJsonRpcNotification,
  createUserMessage,
} from './parser';

// Types
export type {
  // Autonomy and configuration
  AutonomyLevel,
  OutputFormat,
  InputFormat,
  ReasoningEffort,
  ModelId,

  // Events
  DroidEvent,
  BaseEvent,
  SystemEvent,
  MessageEvent,
  ToolCallEvent,
  ToolResultEvent,
  CompletionEvent,
  ThinkingEvent,
  ErrorEvent,
  ProgressEvent,

  // JSON-RPC
  JsonRpcRequest,
  JsonRpcResponse,
  JsonRpcError,
  JsonRpcNotification,

  // Execution
  DroidExecOptions,
  DroidExecResult,
  DroidSession as DroidSessionType,
  DroidEventHandlers,

  // Tools
  DroidTool,
} from './types';

// Tool constants
export { DROID_TOOLS } from './types';
