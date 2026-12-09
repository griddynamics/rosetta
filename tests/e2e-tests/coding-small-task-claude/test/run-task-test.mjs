#!/usr/bin/env node
// Offline test for storage-conditions-task.json and lib/load-task.mjs.
// Part 1 compares every value with what the Markdown parsers in lib/bench-source.mjs,
// lib/judge.mjs and build-case.mjs return today. Part 2 checks that the validator names
// each broken field. Read-only; writes no files.
//
// Usage: node test/run-task-test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as bs from '../lib/bench-source.mjs';
import { verificationChecklist } from '../lib/judge.mjs';
import { buildPromptMd } from '../build-case.mjs';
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
const { runId, section } = bs.runSection('rosetta-flow', 'claude-code', 'small');
const tables = bs.taskTables('small');
const step = n => bs.stepBlock(section, n, 'text').trim();

// --- Part 1: same values as the Markdown parsers -------------------------------------------
check('1.1 run id', () => assert.equal(task.runId, runId));
check('1.2 hidden-question table', () => assert.equal(T.hiddenTable(task), tables.hidden));
check('1.3 extra-answers table', () => assert.equal(T.extraTable(task), tables.extra));
check('1.4 question rows by id', () => assert.deepEqual(T.questionRows(task), {
  hidden: bs.hiddenRows(tables.hidden), extra: bs.hiddenRows(tables.extra),
}));
check('1.5 Q&A rules text', () => assert.equal(T.joinLines(task.qnaRules), bs.automatedRules(tables.rules)));
check('1.6 agent prompt (step 5) and prompt.md', () => {
  assert.equal(T.joinLines(task.agentPrompt), step(5));
  assert.equal(T.joinLines(task.agentPrompt) + '\n', buildPromptMd());
});
check('1.7 post-implementation prompt (step 9)', () => assert.equal(T.joinLines(task.postImplementationPrompt), step(9)));
check('1.8 hidden-question check (step 7), nothing asked', () => assert.equal(T.hiddenCheckText(task), step(7)));
check('1.9 hidden-question check (step 7), some rows asked', () => {
  for (const asked of [[1], [2, 5], [1, 2, 3, 4, 5, 6]]) {
    const legacy = step(7).split('\n').filter(line => {
      const match = /^(\d+)\./.exec(line);
      return !match || !asked.includes(Number(match[1]));
    }).join('\n');
    assert.equal(T.hiddenCheckText(task, asked), legacy, `asked ${asked}`);
  }
});
check('1.10 nothing left to ask when every row was asked', () => {
  assert.equal(T.hiddenCheckText(task, task.hiddenQuestions.map(row => row.id)), null);
});
check('1.11 Done-when checklist', () => assert.deepEqual(T.loadTask().doneWhen, verificationChecklist('small')));
check('1.12 judge inputs: starter prompt and extra table without "First asked in"', () => {
  const text = readFileSync(bs.BENCHMARKS_MD, 'utf8');
  const start = text.indexOf(`### ${bs.TASK_TITLE.small}`);
  const next = text.indexOf('\n### ', start + 1);
  const sec = text.slice(start, next === -1 ? undefined : next);
  assert.equal(T.joinLines(task.starterPrompt) + '\n', /```text\n([\s\S]*?)```/.exec(sec)[1]);
  assert.equal(sec.split('\n')[0].replace(/^### /, ''), task.title);
  const legacyExtra = tables.extra.split('\n').map(line => {
    const cells = line.split('|');
    return cells.length > 5 ? cells.slice(0, -2).join('|') + '|' : line;
  }).join('\n');
  assert.equal(T.extraTable(task, { firstAskedIn: false }), legacyExtra);
});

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
