#!/usr/bin/env node
// A fake `claude` binary for offline testing of controller.mjs / lib/claude-helper.mjs,
// pointed at via `BENCH_CLAUDE_BIN` (per the plan's hard limits: never invoke a real/paid
// `claude -p`). It reads the helper's stdin (prompt file text + payload) the way the real
// CLI would, sniffs which `checks/auto/*.md` prompt was sent, and prints a canned
// `{"total_cost_usd", "structured_output", "is_error"}` JSON on stdout, controlled by
// environment variables the test script sets per scenario. It never reads `--json-schema`
// or validates against it (not needed for these tests); it just returns `is_error:false` and
// a plausible `structured_output` shape for the sniffed call.
import { readFileSync } from 'node:fs';

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

const stdin = readStdin();
// Tests may ask for the exact prompt+payload the helper sent (FAKE_STDIN_LOG = a file path).
if (process.env.FAKE_STDIN_LOG) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.FAKE_STDIN_LOG, stdin + '\n=====END=====\n');
}
const costUsd = Number(process.env.FAKE_COST_USD ?? 0.001);

function reply(structured) {
  process.stdout.write(JSON.stringify({ total_cost_usd: costUsd, is_error: false, structured_output: structured, result: process.env.FAKE_SESSION_EMPTY_RESULT === '1' ? '' : 'ok' }));
  process.exit(0);
}

if (stdin.includes('You are verifying a coding-agent run.') && process.env.FAKE_VERIFICATION_JSON) {
  if (process.env.FAKE_EXPECT_SCHEMA === '1' && !process.argv.includes('--json-schema')) throw new Error('Expected --json-schema');
  reply(JSON.parse(process.env.FAKE_VERIFICATION_JSON));
} else if (stdin.includes('Classify one agent turn')) {
  const kind = process.env.FAKE_CLASSIFY_KIND || 'done';
  const questions = process.env.FAKE_CLASSIFY_QUESTIONS ? JSON.parse(process.env.FAKE_CLASSIFY_QUESTIONS) : [];
  reply({ kind, questions });
} else if (stdin.includes('Simulated product owner')) {
  const answers = process.env.FAKE_ANSWERS
    ? JSON.parse(process.env.FAKE_ANSWERS)
    : [{ question: 'q', source: 'none', rows: [], answer: '' }];
  reply({ answers });
} else if (stdin.includes('Hidden-question check')) {
  const rows = process.env.FAKE_HIDDEN_ROWS ? JSON.parse(process.env.FAKE_HIDDEN_ROWS) : [];
  reply({ rows });
} else {
  // A full "session" call (operator check / after-run / judge step 0.3 & §6 step-2 helper),
  // not a --json-schema call: the real CLI's JSON has `result`, not `structured_output`.
  // `FAKE_SESSION_RESULT` lets a test control this reply (e.g. a verification table for
  // judge step 0.3); default is a harmless no-op result.
  process.stdout.write(JSON.stringify({ total_cost_usd: costUsd, is_error: process.env.FAKE_SESSION_ERROR === '1', result: process.env.FAKE_SESSION_RESULT || 'fake-claude: session call, no-op' }));
}
