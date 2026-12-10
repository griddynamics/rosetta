import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const configPath = 'cases/judge/config.json';
const config = readJson(configPath);
const [checkpoint, scorePath, evidence, attempt] = config.checkpoint.args;
assert.ok(existsSync(checkpoint) && config.setup.every(existsSync));
assert.deepEqual(process.argv.slice(2), ['run', '--config', 'judge.json', '--source', 'cases', '--case', 'judge']);
const prompt = readFileSync('cases/judge/prompt.md', 'utf8');
assert.ok(prompt.includes(scorePath) && prompt.includes('--report') && prompt.includes('[JUDGE_STAGE_COMPLETE]'));
assert.ok(prompt.includes('DELTA reference ONLY'));
const mode = process.env.JUDGE_FIXTURE_MODE;
if (mode === 'fail') process.exit(1);
if (mode === 'no-score') process.exit(0);
const score = JSON.parse(process.env.JUDGE_FIXTURE_SCORE);
const run = score.runs['rosetta-flow'];
if (mode === 'native') {
  config.setup = [];
  config.timeoutSec = 20;
  writeFileSync(configPath, JSON.stringify(config));
  const profile = readJson('judge.json');
  profile.codingagents['claude-code'] = {
    adapter: 'mock', command: process.execPath, args: [process.env.JUDGE_FIXTURE_PTY],
    strategy: 'json-only', submit: 'paste+enter', readiness: {bannerPattern: 'MOCK READY', quietMs: 50}
  };
  writeFileSync('judge.json', JSON.stringify(profile));
  const child = spawnSync(process.execPath, [process.env.JUDGE_FIXTURE_NATIVE_CLI, ...process.argv.slice(2)], {
    stdio: 'inherit', env: { ...process.env, JUDGE_REPLAY_SCORE: JSON.stringify(score), JUDGE_REPLAY_SCORE_PATH: scorePath },
  });
  process.exit(child.status ?? 1);
}
if (mode !== 'missing-objections') run.objections = [];
writeFileSync(scorePath, JSON.stringify(score));
const proof = {id: 'validator-fixture', completedAt: Date.now(),
  scoreDigest: createHash('sha256').update(readFileSync(scorePath)).digest('hex')};
writeFileSync(evidence, JSON.stringify({
  stage: 'done', endStatus: mode === 'unvalidated' ? 'infra-fail' : 'done',
  attempt: mode === 'stale-attempt' ? 'older-attempt' : attempt, validation: proof,
}));
if (mode === 'changed-score') writeFileSync(scorePath, JSON.stringify(score, null, 2));
