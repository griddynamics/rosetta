#!/usr/bin/env node
// Offline stand-in for the case's tool-enabled Claude helpers.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

if (process.argv.includes('--version')) {
  console.log('2.1.305 (offline fixture)');
  process.exit(0);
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

const systemIndex = process.argv.indexOf('--system-prompt');
const schemaIndex = process.argv.indexOf('--json-schema');
if (systemIndex >= 0 && schemaIndex >= 0 && JSON.parse(process.argv[schemaIndex + 1]).properties?.classification) {
  reply({ classification: 'question' });
} else if (systemIndex >= 0 && stdin.includes('The coding agent asked:')) {
  const policy = process.argv[systemIndex + 1];
  if (!policy.includes('Hidden-question table (this task)') || !policy.includes("I don't have that information. Decide yourself.")) {
    throw new Error('workhorse did not receive the case product-owner policy');
  }
  if (schemaIndex < 0 || !JSON.parse(process.argv[schemaIndex + 1]).properties?.decisions) {
    throw new Error('one schema-constrained answer with references was expected');
  }
  reply({ decisions: [{ question: 'What is the maximum length?', answer: 'Plain text, max 250 characters.', references: ['hidden:1'] }] });
} else if (stdin.includes('You are verifying a coding-agent run.') && process.env.FAKE_VERIFICATION_JSON) {
  if (process.env.FAKE_EXPECT_SCHEMA === '1' && !process.argv.includes('--json-schema')) throw new Error('Expected --json-schema');
  reply(JSON.parse(process.env.FAKE_VERIFICATION_JSON));
} else if (stdin.includes('Hidden-question check')) {
  const rows = process.env.FAKE_HIDDEN_ROWS ? JSON.parse(process.env.FAKE_HIDDEN_ROWS) : [];
  reply({ rows });
} else if (process.env.FAKE_OPERATOR_RESULT && stdin.includes('Driver mode (Curiocity completion checkpoint')) {
  const parent = join(process.env.BENCH_RUN_DIR, 'operator-check');
  const round = join(parent, 'round-' + (existsSync(parent) ? readdirSync(parent).length + 1 : 1));
  mkdirSync(round, { recursive: true });
  writeFileSync(join(round, 'result.md'), process.env.FAKE_OPERATOR_RESULT);
  if (process.env.FAKE_FOLLOWUP) writeFileSync(join(round, 'followup.md'), process.env.FAKE_FOLLOWUP);
  reply({});
} else if (process.env.FAKE_AFTER_RUN && stdin.includes('checks/auto/after-run.md')) {
  const report = /^Run report: (.+)$/m.exec(stdin)[1];
  const text = readFileSync(report, 'utf8');
  writeFileSync(report, text.replace(/^tests_pass:.*$/m, 'tests_pass: yes')
    .replace(/^done_checks_passed:.*$/m, 'done_checks_passed: 8'));
  console.log(JSON.stringify({ total_cost_usd: costUsd, result: `after-run: ${process.env.FAKE_AFTER_RUN}` }));
} else {
  // A full "session" call (operator check / after-run / judge step 0.3 & §6 step-2 helper),
  // not a --json-schema call: the real CLI's JSON has `result`, not `structured_output`.
  // `FAKE_SESSION_RESULT` lets a test control this reply (e.g. a verification table for
  // judge step 0.3); default is a harmless no-op result.
  process.stdout.write(JSON.stringify({ total_cost_usd: costUsd, is_error: process.env.FAKE_SESSION_ERROR === '1', result: process.env.FAKE_SESSION_RESULT || 'fake-claude: session call, no-op' }));
}
