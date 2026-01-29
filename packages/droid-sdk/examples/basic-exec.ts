/**
 * Basic droid exec example
 *
 * Run with: npx tsx examples/basic-exec.ts
 */

import { DroidClient } from '../src';

async function main() {
  const client = new DroidClient();

  console.log('Executing droid command...\n');

  const result = await client.exec({
    prompt: 'List the files in this directory and briefly describe what this project does',
    cwd: process.cwd(),
  });

  if (result.success) {
    console.log('Result:\n');
    console.log(result.result);
  } else {
    console.error('Error:', result.error);
  }
}

main().catch(console.error);
