#!/usr/bin/env node
// Offline tests for build-case.mjs (I5: qna.md must carry only the automated no-table rule,
// never the manual operator's "decide, answer, and add a row" instruction). Read-only
// against the real BENCHMARKS.md / checks/auto/answer-questions.md / method file (already
// covered read-only by other suites); this test never writes any file (build-case.mjs's own
// `--check`/no-args CLI entry point is never invoked here, only its exported builder
// functions, so the real checked-in cases/ files are never touched by this test).
//
// Usage: node test/run-build-case-test.mjs
import * as bs from '../lib/bench-source.mjs';
import { buildPromptMd, buildQnaMd } from '../build-case.mjs';

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

const qna = buildQnaMd();

check('1.1 buildQnaMd embeds the manual rules section heading', qna.includes('### Questions that are not in the tables'));
check(
  '1.2 I5: the manual-only "add a row" instruction is NOT present verbatim',
  !qna.includes('If not, decide, answer, and add a row right away to the active table'),
  qna.slice(qna.indexOf('## Rules'), qna.indexOf('## Rules') + 800),
);
check('1.3 I5: the automated replacement bullet is present', qna.includes('If not, the automated-run rule applies (BENCHMARKS.md section 5, "Automated runs (Curiocity)")'));
check('1.4 the Hard fallback section itself is unchanged ("I don\'t have that information. Decide yourself.")', qna.includes("I don't have that information. Decide yourself."));
check('1.5 answers multiple questions separately', qna.includes('one decision per distinct product question, in the order asked'));
check('1.6 native replies omit private grading metadata', qna.includes('Keep table names, row numbers, grading and'));

// Every OTHER bullet of the rules section must survive untouched (only the one conflicting
// bullet is rewritten -- this is not a wholesale rewrite of BENCHMARKS.md section 4).
check('2.1 "Answer the question that was asked, in full" bullet is unchanged', qna.includes('**Answer the question that was asked, in full.**'));
check('2.2 "Never change an answer already given" bullet is unchanged', qna.includes('**Never change an answer already given in a run.**'));
check(
  "2.3 the scoped 'agent's own recommended option' bullet (already correctly manual-only) is unchanged",
  qna.includes('**Questions in no table: the agent\'s own recommended option** (manual runs; automated runs: section 5, "Automated runs (Curiocity)")'),
);

const prompt = buildPromptMd();
check('3.1 buildPromptMd returns non-empty text', prompt.trim().length > 0);

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
