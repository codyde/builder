# @anthropic/droid-sdk

A TypeScript SDK for programmatic interaction with [Factory.ai's](https://factory.ai) `droid exec` command.

## Installation

```bash
npm install @anthropic/droid-sdk
```

**Prerequisites:** Requires the Factory CLI to be installed:

```bash
curl -fsSL https://app.factory.ai/cli | sh
```

## Quick Start

```typescript
import { DroidClient } from '@anthropic/droid-sdk';

const client = new DroidClient();

// Simple one-shot execution
const result = await client.exec({
  prompt: 'Analyze the code structure and list the main components',
  cwd: '/path/to/repo',
});

console.log(result.result);
```

## Features

- **One-shot execution** - Run single commands and get results
- **Streaming events** - Real-time tool calls, messages, and progress
- **Multi-turn sessions** - Maintain conversation context across turns
- **Autonomy levels** - Control what actions the droid can perform
- **TypeScript-first** - Full type definitions for all events and options

## Usage Examples

### Streaming Execution

```typescript
import { DroidClient } from '@anthropic/droid-sdk';

const client = new DroidClient();

const result = await client.exec(
  {
    prompt: 'Refactor the authentication module to use JWT',
    cwd: '/path/to/repo',
    auto: 'low', // Allow file modifications
    outputFormat: 'stream-json',
  },
  {
    onToolCall: (event) => {
      console.log(`🔧 Tool: ${event.toolName}`);
    },
    onMessage: (event) => {
      console.log(`💬 ${event.content}`);
    },
    onProgress: (event) => {
      console.log(`⏳ ${event.message}`);
    },
  }
);

console.log('Done:', result.success);
```

### Multi-Turn Sessions

```typescript
import { DroidClient, DroidSession } from '@anthropic/droid-sdk';

const client = new DroidClient();
const session = new DroidSession(client, {
  cwd: '/path/to/repo',
  auto: 'low',
});

await session.start();

// First turn
const response1 = await session.send('What files are in this project?');
console.log(response1);

// Follow-up (maintains context)
const response2 = await session.send('Show me the main entry point');
console.log(response2);

// Another follow-up
const response3 = await session.send('Add error handling to that file');
console.log(response3);

await session.close();
```

### Spawn Without Waiting

For long-running operations:

```typescript
import { DroidClient } from '@anthropic/droid-sdk';

const client = new DroidClient();

const proc = client.spawn({
  prompt: 'Run the full test suite and fix any failures',
  cwd: '/path/to/repo',
  auto: 'medium',
});

// Listen to events
proc.events.on('event', (event) => {
  console.log(event);
});

// Wait for completion when ready
const result = await proc.completion;
```

## API Reference

### DroidClient

Main client for interacting with droid exec.

```typescript
const client = new DroidClient({
  binaryPath: 'droid', // Path to droid CLI
  defaultCwd: process.cwd(), // Default working directory
  defaultTimeout: 300000, // 5 minutes
  env: {}, // Additional environment variables
});
```

#### Methods

- `exec(options, handlers?)` - Execute and wait for completion
- `spawn(options, handlers?)` - Spawn without waiting
- `createSession(options)` - Create a multi-turn session
- `listTools(cwd?)` - List available tools

### DroidExecOptions

```typescript
interface DroidExecOptions {
  prompt: string;
  cwd?: string;
  auto?: 'low' | 'medium' | 'high';
  outputFormat?: 'text' | 'json' | 'stream-json' | 'stream-jsonrpc';
  model?: string;
  reasoningEffort?: 'off' | 'low' | 'medium' | 'high';
  sessionId?: string;
  enabledTools?: string[];
  disabledTools?: string[];
  timeout?: number;
}
```

### Autonomy Levels

| Level | Permissions |
| --- | --- |
| _(none)_ | Read-only: file reading, git status, analysis |
| `low` | Basic file operations: create, edit, delete |
| `medium` | Development ops: npm, pip, git commit |
| `high` | Production ops: git push to remotes |

### Event Types

```typescript
type DroidEvent =
  | SystemEvent // Session initialization
  | MessageEvent // User/assistant messages
  | ToolCallEvent // Tool invocations
  | ToolResultEvent // Tool results
  | CompletionEvent // Final response
  | ThinkingEvent // Reasoning (extended thinking models)
  | ErrorEvent // Errors
  | ProgressEvent; // Progress updates
```

### Event Handlers

```typescript
interface DroidEventHandlers {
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
```

## DroidSession

For multi-turn conversations:

```typescript
const session = new DroidSession(client, {
  cwd: '/path/to/repo',
  auto: 'low',
  model: 'claude-sonnet-4-5-20250929',
  handlers: {
    onToolCall: (e) => console.log('Tool:', e.toolName),
  },
});

await session.start();

// Session state: 'idle' | 'processing' | 'waiting' | 'closed'
console.log(session.state);

// Send messages
const response = await session.send('Hello');

// Access history
console.log(session.messages);

// Clean up
await session.close();
```

## Advanced Usage

### Custom Models

```typescript
const result = await client.exec({
  prompt: 'Analyze this code',
  model: 'claude-opus-4-5-20250929',
  reasoningEffort: 'high',
});
```

### Tool Filtering

```typescript
const result = await client.exec({
  prompt: 'Read and analyze the codebase',
  enabledTools: ['Read', 'Glob', 'Grep'], // Only allow these
  // OR
  disabledTools: ['Execute', 'Bash'], // Block these
});
```

### Environment Variables

```typescript
const client = new DroidClient({
  env: {
    ANTHROPIC_API_KEY: 'sk-...',
    CUSTOM_VAR: 'value',
  },
});
```

## License

MIT
