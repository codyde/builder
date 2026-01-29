/**
 * Multi-turn session example
 *
 * Run with: npx tsx examples/multi-turn.ts
 */

import { DroidClient, DroidSession } from '../src';

async function main() {
  const client = new DroidClient();

  console.log('Creating multi-turn session...\n');

  const session = new DroidSession(client, {
    cwd: process.cwd(),
    auto: 'low', // Allow file modifications
    handlers: {
      onToolCall: (event) => {
        console.log(`  🔧 ${event.toolName}`);
      },
    },
  });

  // Listen to state changes
  session.on('stateChange', (newState, oldState) => {
    console.log(`  [State: ${oldState} → ${newState}]`);
  });

  try {
    await session.start();
    console.log(`Session ID: ${session.sessionId}\n`);

    // Turn 1
    console.log('👤 User: What files are in the src directory?');
    const response1 = await session.send('What files are in the src directory?');
    console.log(`🤖 Assistant: ${response1.slice(0, 500)}...\n`);

    // Turn 2
    console.log('👤 User: Which file contains the main client class?');
    const response2 = await session.send('Which file contains the main client class?');
    console.log(`🤖 Assistant: ${response2.slice(0, 500)}...\n`);

    // Turn 3
    console.log('👤 User: What methods does it export?');
    const response3 = await session.send('What methods does it export?');
    console.log(`🤖 Assistant: ${response3.slice(0, 500)}...\n`);

    console.log('--- Message History ---');
    for (const msg of session.messages) {
      console.log(`${msg.role}: ${msg.content.slice(0, 100)}...`);
    }
  } finally {
    await session.close();
    console.log('\nSession closed.');
  }
}

main().catch(console.error);
