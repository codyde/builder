/**
 * Streaming events example
 *
 * Run with: npx tsx examples/streaming.ts
 */

import { DroidClient, DroidEvent } from '../src';

async function main() {
  const client = new DroidClient();

  console.log('Starting streaming execution...\n');

  const result = await client.exec(
    {
      prompt: 'Analyze the package.json and explain each dependency',
      cwd: process.cwd(),
      outputFormat: 'stream-json',
    },
    {
      onSystem: (event) => {
        console.log(`📋 Session started: ${event.sessionId}`);
        console.log(`   Model: ${event.model}`);
        console.log(`   Tools: ${event.tools.length} available\n`);
      },

      onToolCall: (event) => {
        console.log(`🔧 Tool call: ${event.toolName}`);
        if (event.input && Object.keys(event.input).length > 0) {
          console.log(`   Input: ${JSON.stringify(event.input, null, 2)}`);
        }
      },

      onToolResult: (event) => {
        const preview = event.output.slice(0, 100);
        console.log(`   Result: ${preview}${event.output.length > 100 ? '...' : ''}\n`);
      },

      onMessage: (event) => {
        if (event.role === 'assistant') {
          console.log(`💬 Assistant: ${event.content.slice(0, 200)}...`);
        }
      },

      onThinking: (event) => {
        console.log(`🧠 Thinking: ${event.content.slice(0, 100)}...`);
      },

      onProgress: (event) => {
        console.log(`⏳ ${event.message}`);
      },

      onError: (event) => {
        console.error(`❌ Error: ${event.message}`);
      },

      onCompletion: (event) => {
        console.log(`\n✅ Completed (success: ${event.success})`);
      },
    }
  );

  console.log('\n--- Final Result ---\n');
  console.log(result.result);
}

main().catch(console.error);
