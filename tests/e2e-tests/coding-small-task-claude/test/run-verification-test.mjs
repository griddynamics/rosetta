#!/usr/bin/env node
// Offline regression: exact archived S-CC-06 reply, no Claude calls or report mutation.
// Fixture copied verbatim from runs/small-storage-conditions/claude-code/rosetta-flow/
// session/step03-verification-reply.md, run started 2026-12-02.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verificationSchema, summarizeStructuredVerification, legacyChecklistVerification } from '../lib/verification.mjs';
import { parseVerificationTable, summarizeVerification, verificationChecklist } from '../lib/judge.mjs';
import * as H from '../lib/claude-helper.mjs';

const oauthFixture = { CLAUDE_CODE_OAUTH_TOKEN: 'test-token', CLAUDE_CODE_OTHER: 'remove', ANTHROPIC_API_KEY: 'remove' };
assert.equal(H.helperEnv(oauthFixture).CLAUDE_CODE_OAUTH_TOKEN, undefined);
const ciEnv = H.helperEnv({ ...oauthFixture, CURIOCITY_CLAUDE_CI_OAUTH: '1' });
assert.equal(ciEnv.CLAUDE_CODE_OAUTH_TOKEN, 'test-token');
assert.equal(ciEnv.CLAUDE_CODE_OTHER, undefined);
assert.equal(ciEnv.ANTHROPIC_API_KEY, undefined);
import { fileURLToPath } from 'node:url';
const reply = readFileSync(new URL('./fixtures/scc06-20261202-verification-reply.md', import.meta.url), 'utf8');
const expected = [
  'Staff can set, edit and clear it in the dashboard',
  'Stored and exposed through the API',
  'Storefront shows it when set, nothing extra when empty',
  'Existing products keep working', 'Tests pass',
].map((item, i) => ({id: `C${i + 1}`, item}));
assert.equal(summarizeVerification(reply), ''); // reproduce the original failure
assert.equal(parseVerificationTable(reply).unrecognized.length, 16);
const migrated = legacyChecklistVerification(reply, expected);
assert.deepEqual(migrated.errors, []);
assert.equal(migrated.value, '3/5');
assert.equal(migrated.data.checklist[0].status, 'partially');
assert.equal(migrated.data.checklist[0].explanation, 'edit page only');
assert.ok(migrated.data.checklist[2].evidence.includes('|| null')); // escaped pipe stays in evidence
assert.equal(legacyChecklistVerification(reply.replace(/^\| # \|/gm, '|').replace(/^\| [1-5] \|/gm, '|'), expected).value, '3/5');
assert.equal(migrated.data.checklist.length, 5); // decisions/promises never change scope
assert.equal(legacyChecklistVerification(reply.replace('partially (edit page only)', 'probably fine'), expected).value, '');
assert.equal(legacyChecklistVerification(reply.replace('| 2 | Stored', '| 1 | Stored'), expected).value, '');
assert.equal(legacyChecklistVerification('no table', expected).value, '');

const summarize = (data) => summarizeStructuredVerification(data, expected);
const clone = () => structuredClone(migrated.data);
for (const mutate of [
  d => d.checklist.pop(),
  d => d.checklist.push({...d.checklist[0]}),
  d => d.checklist[0].id = 'C99',
  d => d.checklist[0].item = 'different requirement',
  d => d.checklist[0].status = 'implemented (mostly)',
  d => delete d.checklist[0].evidence,
  d => delete d.decisions,
  d => d.promises.push({id:'P1', item:'x', status:'confirmed', evidence:'none', explanation:''}),
]) {
  const data = clone(); mutate(data);
  assert.equal(summarize(data).value, '');
  assert.ok(summarize(data).errors.length);
}
assert.ok(summarize(null).errors.length);
const allNA = clone(); allNA.checklist.forEach(r => r.status = 'not applicable');
assert.deepEqual(summarize(allNA), {value:'', errors:[]});
const partialNA = clone(); partialNA.checklist[0].status = 'not applicable';
assert.equal(summarize(partialNA).value, '3/4');
const extra = clone(); extra.decisions.push({id:'D1',item:'decision',status:'not implemented',evidence:'none',explanation:''});
assert.equal(summarize(extra).value, '3/5');
extra.decisions.push({...extra.decisions[0]});
assert.ok(summarize(extra).errors.some(e => e.includes('duplicate')));
assert.equal(verificationChecklist('small').length, 5);
assert.deepEqual(verificationSchema().required, ['checklist','decisions','promises']);
// Verify schema-constrained full-tools helper output is actually passed through.
const fake = fileURLToPath(new URL('./fake-claude.mjs', import.meta.url));
const result = H.session('You are verifying a coding-agent run.', [], [], {
  ...process.env, BENCH_CLAUDE_BIN: fake, FAKE_VERIFICATION_JSON: JSON.stringify(migrated.data), FAKE_EXPECT_SCHEMA: '1', FAKE_SESSION_EMPTY_RESULT: '1',
}, {schema:verificationSchema()});
assert.equal(result.result, '');
assert.deepEqual(result.structuredOutput, migrated.data);
assert.deepEqual(result.raw.structured_output, migrated.data);
console.log('ALL OK: saved-reply regression, strict contract, scope, helper transport');
