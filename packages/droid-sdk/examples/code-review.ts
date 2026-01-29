/**
 * Automated code review example
 *
 * Run with: npx tsx examples/code-review.ts <file-path>
 */

import { DroidClient } from '../src';

async function reviewFile(filePath: string) {
  const client = new DroidClient();

  console.log(`Reviewing: ${filePath}\n`);

  const result = await client.exec(
    {
      prompt: `Review the code in ${filePath} for:
1. Potential bugs or errors
2. Security vulnerabilities
3. Performance issues
4. Code style and best practices

Provide specific, actionable feedback with line numbers where applicable.`,
      cwd: process.cwd(),
      outputFormat: 'stream-json',
    },
    {
      onToolCall: (event) => {
        if (event.toolName === 'Read') {
          console.log(`📖 Reading: ${event.input.path || event.input.file_path}`);
        }
      },
    }
  );

  if (result.success) {
    console.log('\n--- Code Review Results ---\n');
    console.log(result.result);
  } else {
    console.error('Review failed:', result.error);
    process.exit(1);
  }
}

// Get file path from command line
const filePath = process.argv[2];

if (!filePath) {
  console.error('Usage: npx tsx examples/code-review.ts <file-path>');
  process.exit(1);
}

reviewFile(filePath).catch(console.error);
