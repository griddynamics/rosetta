#!/usr/bin/env node
// Offline test for storage-conditions-task.json and lib/load-task.mjs.
// Part 1 checks the loaded values and the files generated from them (prompt.md, qna.md, the
// judge input golden file). Part 2 checks that the validator names each broken field.
// Read-only; writes no files.
//
// Usage: node test/run-task-test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { buildPromptMd, buildQnaMd } from '../build-case.mjs';
import { buildTaskMd, verificationChecklist } from '../lib/judge.mjs';
import * as T from '../lib/load-task.mjs';

let failures = 0;
function check(label, fn) {
  try {
    fn();
    console.log(`ok - ${label}`);
  } catch (error) {
    failures++;
    console.log(`NOT OK - ${label}: ${String(error.message).split('\n').slice(0, 6).join(' / ')}`);
  }
}

const task = T.loadTask();
const here = dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(join(here, '..', ...parts), 'utf8');

// --- Part 1: values and generated files ----------------------------------------------------
check('1.1 run id and task id', () => {
  assert.equal(task.runId, 'S-CC-06');
  assert.equal(task.id, 'small');
});
check('1.2 prompt.md is generated from agentPrompt', () => {
  assert.equal(buildPromptMd(), T.joinLines(task.agentPrompt) + '\n');
  assert.equal(read('prompt.md'), buildPromptMd());
});
check('1.3 qna.md is generated from the data file', () => assert.equal(read('qna.md'), buildQnaMd()));
check('1.4 judge input matches the golden file', () => assert.equal(buildTaskMd('small'), read('test', 'fixtures', 'judge-task-small.md')));
check('1.5 tables have one row per question', () => {
  assert.equal(T.hiddenTable(task).split('\n').length, task.hiddenQuestions.length + 2);
  assert.equal(T.extraTable(task).split('\n').length, task.extraAnswers.length + 2);
});
check('1.6 question rows by id', () => {
  const rows = T.questionRows(task);
  assert.deepEqual(Object.keys(rows.hidden).map(Number), task.hiddenQuestions.map(row => row.id));
  assert.deepEqual(Object.keys(rows.extra).map(Number), task.extraAnswers.map(row => row.id));
  assert.equal(rows.hidden[1].question, task.hiddenQuestions[0].question);
});
check('1.7 extra table without "First asked in"', () => {
  assert.ok(T.extraTable(task).includes('First asked in'));
  assert.ok(!T.extraTable(task, { firstAskedIn: false }).includes('First asked in'));
});
check('1.8 hidden-question check, nothing asked, lists every question', () => {
  const lines = T.hiddenCheckText(task).split('\n');
  assert.equal(lines.filter(line => /^\d+\./.test(line)).length, task.hiddenQuestions.length);
});
check('1.9 hidden-question check leaves out the rows already asked', () => {
  const lines = T.hiddenCheckText(task, [2, 5]).split('\n');
  assert.equal(lines.filter(line => /^\d+\./.test(line)).length, task.hiddenQuestions.length - 2);
  assert.ok(!lines.some(line => /^(2|5)\./.test(line)));
});
check('1.10 nothing left to ask when every row was asked', () => {
  assert.equal(T.hiddenCheckText(task, task.hiddenQuestions.map(row => row.id)), null);
});
check('1.11 Done-when checklist', () => {
  assert.deepEqual(verificationChecklist('small'), task.doneWhen);
  assert.deepEqual(task.doneWhen.map(entry => entry.id), ['C1', 'C2', 'C3', 'C4', 'C5']);
});
check('1.12 taskById rejects another task', () => assert.throws(() => T.taskById('large'), /no task data for "large"/));

// --- Part 2: the validator names each broken field -----------------------------------------
const copy = () => structuredClone(task);
function rejects(label, mutate, expected) {
  check(`2.x validator: ${label}`, () => {
    const broken = copy();
    mutate(broken);
    assert.throws(() => T.validateTask(broken), error => error.message.includes(expected), `expected "${expected}"`);
  });
}
rejects('unknown version', t => { t.version = 2; }, 'version:');
rejects('empty run id', t => { t.runId = ' '; }, 'runId:');
rejects('empty agent prompt', t => { t.agentPrompt = []; }, 'agentPrompt:');
rejects('agent prompt without the starter prompt', t => { t.agentPrompt = ['something else']; }, 'agentPrompt: must contain starterPrompt');
rejects('duplicate hidden id', t => { t.hiddenQuestions[1].id = t.hiddenQuestions[0].id; }, 'hiddenQuestions[1].id: duplicate');
rejects('pipe in a table cell', t => { t.hiddenQuestions[0].answer = 'a | b'; }, 'hiddenQuestions[0].answer: must not contain');
rejects('empty extra answer', t => { t.extraAnswers[2].answer = ''; }, 'extraAnswers[2].answer');
rejects('check item for an unknown hidden question', t => { t.hiddenCheck.items[0].hiddenId = 99; }, 'hiddenCheck.items[0].hiddenId: no hidden question 99');
rejects('hidden question without a check item', t => { t.hiddenCheck.items.pop(); }, 'has no check item');
rejects('bad Done-when id', t => { t.doneWhen[0].id = 'X1'; }, 'doneWhen[0].id');
rejects('duplicate Done-when id', t => { t.doneWhen[1].id = 'C1'; }, 'doneWhen[1].id: duplicate');
check('2.y validator lists several problems at once', () => {
  const broken = copy();
  broken.runId = '';
  broken.hiddenQuestions[0].id = 0;
  assert.throws(() => T.validateTask(broken), error => /runId:/.test(error.message) && /hiddenQuestions\[0\]\.id/.test(error.message));
});

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nALL OK');
