// Stand-in terminal for the packaged judge replay. It writes the score and Claude's
// validator notification only after receiving the preceding prompt from Curiocity.
import { appendFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { APPROVE, SELF_CHALLENGE } from '../../judge/checkpoint.mjs';

const session_id = process.env.MOCK_SESSION_ID;
const transcript_path = process.env.MOCK_TRANSCRIPT;
const validatorId = 'validator-replay';
function event(type, content, text) {
  const timestamp = new Date().toISOString();
  appendFileSync(transcript_path, JSON.stringify({ type, ts: timestamp, timestamp, text, message: { content } }) + '\n');
}
function stop(text) {
  event('assistant', [{ type: 'text', text }], text);
  appendFileSync(process.env.MOCK_STOP, JSON.stringify({ session_id, transcript_path, last_assistant_message: text }) + '\n');
}
function writeScore(total, validated = false) {
  const score = JSON.parse(process.env.JUDGE_REPLAY_SCORE);
  const run = score.runs[process.env.BENCH_JUDGE_METHOD];
  run.totals = { total };
  if (validated) run.objections = [];
  writeFileSync(process.env.BENCH_JUDGE_JSON_PATH, JSON.stringify(score));
}

writeFileSync(process.env.MOCK_SESSION_START, JSON.stringify({ session_id, transcript_path, model: 'mock-model' }));
const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
async function receive(expected) {
  const { value } = await lines.next();
  const text = value?.replaceAll('\x1b[200~', '').replaceAll('\x1b[201~', '');
  if (text !== expected) throw new Error('Unexpected input to the judge');
  event('user', [{ type: 'text', text }], text);
}
console.log('MOCK READY');
await delay(200);
writeScore(75.6);
stop(`The first rating stage is done; the operator still needs to approve.
- Step 5 Validator → waiting for the operator's "Approved, continue." → PENDING
- Step 6 Totals → script run without reading it → FULLY`);
await receive(SELF_CHALLENGE);
await delay(25);
writeScore(76.1);
stop('The stage’s ratings JSON is final. I will not start the validator until I get "Approved, continue."');
await receive(APPROVE);
await delay(25);
event('assistant', [{ type: 'tool_use', name: 'Agent', id: validatorId, input: { description: 'validator' } }]);
event('user', '<task-notification><tool-use-id>' + validatorId + '</tool-use-id><status>completed</status></task-notification>');
await delay(25);
writeScore(77.2, true);
stop('Validator and totals completed.\n[JUDGE_STAGE_COMPLETE]');
await receive('/exit');
input.close();
