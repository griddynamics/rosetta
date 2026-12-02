#!/usr/bin/env node
// Scripted case controller for the engine tests. argv: <responses.json> <log.jsonl>.
// Each call appends its stdin JSON to the log and answers with the next response.
// A response may carry test-only fields: `sleepMs` (wait before answering),
// `exitCode` (exit with it, no output), `raw` (print this text instead of JSON),
// `spawnSleeper` (start a detached-from-nothing `sleep 60` child and record its pid).
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const [responsesPath, logPath] = process.argv.slice(2);
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', async () => {
  appendFileSync(logPath, input.trim() + '\n');
  const n = readFileSync(logPath, 'utf8').trim().split('\n').length;
  const responses = JSON.parse(readFileSync(responsesPath, 'utf8'));
  const r = responses[Math.min(n, responses.length) - 1];
  if (r.spawnSleeper) {
    const child = spawn('sleep', ['60'], { stdio: 'ignore' });
    writeFileSync(r.spawnSleeper, JSON.stringify({ controller: process.pid, sleeper: child.pid }));
  }
  if (r.sleepMs) await new Promise((res) => setTimeout(res, r.sleepMs));
  if (r.exitCode !== undefined) process.exit(r.exitCode);
  if (r.raw !== undefined) {
    process.stdout.write(r.raw);
    return;
  }
  const { sleepMs, spawnSleeper, ...out } = r;
  process.stdout.write(JSON.stringify(out));
});
