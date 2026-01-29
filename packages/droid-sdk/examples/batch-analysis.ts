/**
 * Batch codebase analysis example
 *
 * Spawns multiple droid processes in parallel for faster analysis.
 *
 * Run with: npx tsx examples/batch-analysis.ts
 */

import { DroidClient } from '../src';

interface AnalysisTask {
  name: string;
  prompt: string;
}

const tasks: AnalysisTask[] = [
  {
    name: 'Structure',
    prompt: 'Analyze the project structure and describe the architecture',
  },
  {
    name: 'Dependencies',
    prompt: 'List all dependencies and identify any that are outdated or have security issues',
  },
  {
    name: 'Types',
    prompt: 'Review the TypeScript types in the src directory for completeness and correctness',
  },
  {
    name: 'Tests',
    prompt: 'Check if there are any tests and assess test coverage',
  },
];

async function runAnalysis(client: DroidClient, task: AnalysisTask): Promise<string> {
  const result = await client.exec({
    prompt: task.prompt,
    cwd: process.cwd(),
  });

  return result.success ? result.result ?? '' : `Error: ${result.error}`;
}

async function main() {
  const client = new DroidClient();

  console.log('Starting batch analysis...\n');
  console.log(`Running ${tasks.length} analyses in parallel...\n`);

  const startTime = Date.now();

  // Run all tasks in parallel
  const results = await Promise.all(
    tasks.map(async (task) => {
      console.log(`⏳ Starting: ${task.name}`);
      const result = await runAnalysis(client, task);
      console.log(`✅ Completed: ${task.name}`);
      return { name: task.name, result };
    })
  );

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log(`\n--- Analysis Results (${elapsed}s) ---\n`);

  for (const { name, result } of results) {
    console.log(`## ${name}\n`);
    console.log(result);
    console.log('\n---\n');
  }
}

main().catch(console.error);
