#!/usr/bin/env node
// Fake `claude` binary for the claude-cli provider tests. It records its argv, cwd,
// env and stdin to $FAKE_CLAUDE_LOG (one JSON line per call) and answers per
// $FAKE_CLAUDE_MODE: ok | object | toplevel-usage | is-error | not-json | bad-object | hang.
import { appendFileSync, readdirSync } from 'node:fs';

const args = process.argv.slice(2);
if (args[0] === '--version') {
  process.stdout.write('9.9.9 (Claude Code)\n');
  process.exit(0);
}
let stdin = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (stdin += d));
process.stdin.on('end', () => {
  const mode = process.env.FAKE_CLAUDE_MODE ?? 'ok';
  if (process.env.FAKE_CLAUDE_LOG) {
    appendFileSync(
      process.env.FAKE_CLAUDE_LOG,
      JSON.stringify({ args, pid: process.pid, cwd: process.cwd(), cwdEntries: readdirSync(process.cwd()),
        env: {
          CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR,
          CLAUDE_CODE_X: process.env.CLAUDE_CODE_X,
          ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
        }, stdin }) + '\n',
    );
  }
  const model = args[args.indexOf('--model') + 1];
  const modelUsage = {
    [model]: { inputTokens: 3, outputTokens: 40, cacheReadInputTokens: 100, cacheCreationInputTokens: 900, costUSD: 0.02 },
    'claude-haiku-5-5': { inputTokens: 500, outputTokens: 10, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.001 },
  };
  const base = { type: 'result', is_error: false, total_cost_usd: 0.021, num_turns: 1 };
  switch (mode) {
    case 'hang':
      setTimeout(() => {}, 1e9);
      return;
    case 'not-json':
      process.stdout.write('Error: something broke\n');
      process.exit(1);
      return;
    case 'is-error':
      process.stdout.write(JSON.stringify({ ...base, is_error: true, result: 'Credit balance is too low' }));
      process.exit(1);
      return;
    case 'object':
      process.stdout.write(
        JSON.stringify({ ...base, result: '{"kind":"done"}', structured_output: { kind: 'done' }, modelUsage }),
      );
      return;
    case 'bad-object':
      process.stdout.write(JSON.stringify({ ...base, result: '{}', structured_output: { kind: 42 }, modelUsage }));
      return;
    case 'missing-cost':
      process.stdout.write(JSON.stringify({ result: 'pong', modelUsage }));
      return;
    case 'missing-text':
      process.stdout.write(JSON.stringify({ modelUsage }));
      return;
    case 'toplevel-usage':
      process.stdout.write(
        JSON.stringify({
          ...base,
          result: 'pong',
          usage: { input_tokens: 7, output_tokens: 8, cache_read_input_tokens: 9, cache_creation_input_tokens: 10 },
        }),
      );
      return;
    default:
      process.stdout.write(JSON.stringify({ ...base, result: 'pong', modelUsage }));
  }
});
