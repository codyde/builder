/**
 * Factory.ai Droid SDK - Type Definitions
 *
 * Based on the droid exec command's JSON-RPC streaming protocol
 * @see https://docs.factory.ai/cli/droid-exec/overview
 */

// ============================================================================
// Autonomy Levels
// ============================================================================

/**
 * Autonomy levels control what actions the droid can perform
 * - undefined/none: Read-only (file reading, git status, analysis)
 * - low: Basic file operations (create, edit, delete)
 * - medium: Development ops (npm, pip, git commit)
 * - high: Production ops (git push to remotes)
 */
export type AutonomyLevel = 'low' | 'medium' | 'high';

// ============================================================================
// Output Formats
// ============================================================================

/**
 * Output format options for droid exec
 * - text: Human-readable default
 * - json: Structured JSON response
 * - stream-json: Real-time JSONL events
 * - stream-jsonrpc: Multi-turn JSON-RPC protocol for SDK integration
 * - debug: Detailed debug events (useful for UI streaming)
 */
export type OutputFormat = 'text' | 'json' | 'stream-json' | 'stream-jsonrpc' | 'debug';

/**
 * Input format for multi-turn sessions
 */
export type InputFormat = 'text' | 'stream-jsonrpc';

// ============================================================================
// Model Configuration
// ============================================================================

/**
 * Reasoning effort levels for supported models
 */
export type ReasoningEffort = 'off' | 'low' | 'medium' | 'high';

/**
 * Common model identifiers
 */
export type ModelId =
  | 'claude-opus-4-5-20250929'
  | 'claude-sonnet-4-5-20250929'
  | 'claude-haiku-3-5-20241022'
  | 'gpt-4o'
  | 'gpt-4o-mini'
  | 'o1'
  | 'o1-mini'
  | 'o3-mini'
  | 'gemini-2.0-flash'
  | 'gemini-2.5-pro'
  | string; // Allow custom models with custom: prefix

// ============================================================================
// Event Types - Stream JSON / Debug Format
// ============================================================================

/**
 * Base event structure
 */
export interface BaseEvent {
  type: string;
  timestamp?: string;
}

/**
 * System initialization event
 */
export interface SystemEvent extends BaseEvent {
  type: 'system';
  sessionId: string;
  model: string;
  tools: string[];
}

/**
 * Message event (user or assistant)
 */
export interface MessageEvent extends BaseEvent {
  type: 'message';
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Tool call event - when the agent invokes a tool
 */
export interface ToolCallEvent extends BaseEvent {
  type: 'tool_call';
  toolName: string;
  toolCallId: string;
  input: Record<string, unknown>;
}

/**
 * Tool result event - result from tool execution
 */
export interface ToolResultEvent extends BaseEvent {
  type: 'tool_result';
  toolCallId: string;
  output: string;
  isError?: boolean;
}

/**
 * Completion event - final response
 */
export interface CompletionEvent extends BaseEvent {
  type: 'completion';
  finalText: string;
  sessionId: string;
  success: boolean;
}

/**
 * Thinking/reasoning event (when using extended thinking models)
 */
export interface ThinkingEvent extends BaseEvent {
  type: 'thinking';
  content: string;
}

/**
 * Error event
 */
export interface ErrorEvent extends BaseEvent {
  type: 'error';
  message: string;
  code?: string;
}

/**
 * Progress event for long-running operations
 */
export interface ProgressEvent extends BaseEvent {
  type: 'progress';
  message: string;
  percent?: number;
}

/**
 * Union of all event types
 */
export type DroidEvent =
  | SystemEvent
  | MessageEvent
  | ToolCallEvent
  | ToolResultEvent
  | CompletionEvent
  | ThinkingEvent
  | ErrorEvent
  | ProgressEvent;

// ============================================================================
// JSON-RPC Protocol Types
// ============================================================================

/**
 * JSON-RPC 2.0 request structure
 */
export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
}

/**
 * JSON-RPC 2.0 response structure
 */
export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number;
  result?: unknown;
  error?: JsonRpcError;
}

/**
 * JSON-RPC error structure
 */
export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

/**
 * JSON-RPC notification (no id, no response expected)
 */
export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: Record<string, unknown>;
}

// ============================================================================
// Exec Configuration
// ============================================================================

/**
 * Configuration options for droid exec
 */
export interface DroidExecOptions {
  /** The prompt/instruction for the droid */
  prompt: string;

  /** Working directory for the droid to operate in */
  cwd?: string;

  /** Autonomy level */
  auto?: AutonomyLevel;

  /** Output format */
  outputFormat?: OutputFormat;

  /** Input format for multi-turn sessions */
  inputFormat?: InputFormat;

  /** Model to use */
  model?: ModelId;

  /** Reasoning effort level */
  reasoningEffort?: ReasoningEffort;

  /** Session ID to continue an existing session */
  sessionId?: string;

  /** List of tools to enable (comma or space separated) */
  enabledTools?: string[];

  /** List of tools to disable */
  disabledTools?: string[];

  /** Read prompt from file instead of inline */
  promptFile?: string;

  /** Timeout in milliseconds */
  timeout?: number;

  /** Environment variables to pass to the process */
  env?: Record<string, string>;

  /** Skip permission checks (DANGEROUS - only for isolated environments) */
  skipPermissionsUnsafe?: boolean;
}

// ============================================================================
// Response Types
// ============================================================================

/**
 * Structured JSON response from droid exec
 */
export interface DroidExecResult {
  success: boolean;
  result?: string;
  error?: string;
  sessionId: string;
  model: string;
  tokensUsed?: {
    input: number;
    output: number;
  };
}

/**
 * Session information
 */
export interface DroidSession {
  id: string;
  model: string;
  createdAt: Date;
  lastActivityAt: Date;
  tools: string[];
  autonomyLevel?: AutonomyLevel;
}

// ============================================================================
// Client Event Handlers
// ============================================================================

/**
 * Event handler types for streaming
 */
export interface DroidEventHandlers {
  onSystem?: (event: SystemEvent) => void;
  onMessage?: (event: MessageEvent) => void;
  onToolCall?: (event: ToolCallEvent) => void;
  onToolResult?: (event: ToolResultEvent) => void;
  onCompletion?: (event: CompletionEvent) => void;
  onThinking?: (event: ThinkingEvent) => void;
  onError?: (event: ErrorEvent) => void;
  onProgress?: (event: ProgressEvent) => void;
  onRawEvent?: (event: DroidEvent) => void;
}

// ============================================================================
// Tool Definitions
// ============================================================================

/**
 * Common tool names available in droid exec
 */
export const DROID_TOOLS = {
  // File operations
  READ: 'Read',
  WRITE: 'Write',
  EDIT: 'Edit',

  // Search operations
  GLOB: 'Glob',
  GREP: 'Grep',

  // Execution
  EXECUTE: 'Execute',
  BASH: 'Bash',

  // Git operations
  GIT_STATUS: 'GitStatus',
  GIT_DIFF: 'GitDiff',
  GIT_LOG: 'GitLog',
  GIT_COMMIT: 'GitCommit',

  // Web operations
  WEB_FETCH: 'WebFetch',
  WEB_SEARCH: 'WebSearch',

  // Notebook operations
  NOTEBOOK_EDIT: 'NotebookEdit',
} as const;

export type DroidTool = typeof DROID_TOOLS[keyof typeof DROID_TOOLS];
