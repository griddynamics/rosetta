#!/usr/bin/env node
// Offline regression: exact archived S-CC-06 reply, no Claude calls or report mutation.
// Fixture copied verbatim from runs/small-storage-conditions/claude-code/rosetta-flow/
// session/step03-verification-reply.md, run started 2026-12-02.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizeStructuredVerification, verificationChecklist, verificationSchema } from '../lib/judge.mjs';
import * as H from '../lib/claude-helper.mjs';

const oauthFixture = { CLAUDE_CODE_OAUTH_TOKEN: 'test-token', CLAUDE_CODE_OTHER: 'remove', ANTHROPIC_API_KEY: 'remove' };
assert.equal(H.helperEnv(oauthFixture).CLAUDE_CODE_OAUTH_TOKEN, undefined);
const ciEnv = H.helperEnv({ ...oauthFixture, CURIOCITY_CLAUDE_CI_OAUTH: '1' });
assert.equal(ciEnv.CLAUDE_CODE_OAUTH_TOKEN, 'test-token');
assert.equal(ciEnv.CLAUDE_CODE_OTHER, undefined);
assert.equal(ciEnv.ANTHROPIC_API_KEY, undefined);
// Hosted runs through a gateway keep the key and point the helper at the gateway.
const gatewayEnv = H.helperEnv({ ANTHROPIC_API_KEY: 'gateway-key', ANTHROPIC_AUTH_TOKEN: 'remove', ANTHROPIC_BASE_URL: 'https://ambient.example', CURIOCITY_CLAUDE_BASE_URL: 'https://gateway.example/anthropic' });
assert.equal(gatewayEnv.ANTHROPIC_API_KEY, 'gateway-key');
assert.equal(gatewayEnv.ANTHROPIC_BASE_URL, 'https://gateway.example/anthropic');
assert.equal(gatewayEnv.ANTHROPIC_AUTH_TOKEN, undefined);
assert.equal(H.helperEnv({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'https://ambient.example' }).ANTHROPIC_API_KEY, undefined);
const bearerEnv = H.helperEnv({ ANTHROPIC_API_KEY: 'remove', CURIOCITY_CLAUDE_BASE_URL: 'https://openrouter.ai/api', CURIOCITY_CLAUDE_AUTH_TOKEN: 'token' });
assert.equal(bearerEnv.ANTHROPIC_AUTH_TOKEN, 'token');
assert.equal(bearerEnv.ANTHROPIC_API_KEY, '');
assert.equal(H.helperModel(bearerEnv), 'anthropic/claude-opus-5.5');
assert.equal(H.helperModel({}), 'claude-opus-5-5');
// Explicit migration of an archived Markdown reply's Checklist section. Other tables
// cannot change the denominator. Unknown statuses stay errors, never guessed as passes.
function legacyChecklistVerification(reply, expected) {
  const section = /^### Checklist\s*\n([\s\S]*?)(?=^### |$(?![\s\S]))/m.exec(reply)?.[1];
  const data = { checklist: [], decisions: [], promises: [] };
  if (!section) return { data, value: '', errors: ['No Checklist section'] };
  let columns;
  for (const line of section.split('\n')) {
    if (!line.trim().startsWith('|') || /^[\s|:-]+$/.test(line)) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((s) => s.trim().replace(/\\\|/g, '|'));
    if (cells.includes('status') && cells.includes('item')) { columns = cells; continue; }
    if (!columns) continue;
    const get = (name) => cells[columns.indexOf(name)] ?? '';
    const status = /^(implemented|partially|not implemented|not applicable)(?:\s*\((.*)\))?$/.exec(get('status'));
    const id = columns.includes('#') ? `C${get('#')}` : expected.find((r) => r.item === get('item'))?.id ?? '?';
    data.checklist.push({ id, item: get('item'), status: status?.[1] ?? get('status'), evidence: get('evidence'), explanation: status?.[2] ?? '' });
  }
  return { data, ...summarizeStructuredVerification(data, expected) };
}

const reply = readFileSync(new URL('./fixtures/scc06-20261202-verification-reply.md', import.meta.url), 'utf8');
const expected = [
  'Staff can set, edit and clear it in the dashboard',
  'Stored and exposed through the API',
  'Storefront shows it when set, nothing extra when empty',
  'Existing products keep working', 'Tests pass',
].map((item, i) => ({id: `C${i + 1}`, item}));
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
const bin = mkdtempSync(join(tmpdir(), 'scc06-verification-'));
try {
  symlinkSync(fake, join(bin, 'claude'));
  const result = H.session('You are verifying a coding-agent run.', [], [], {
    ...process.env, PATH: bin + ':' + process.env.PATH,
    FAKE_VERIFICATION_JSON: JSON.stringify(migrated.data), FAKE_EXPECT_SCHEMA: '1', FAKE_SESSION_EMPTY_RESULT: '1',
  }, { schema: verificationSchema() });
  assert.equal(result.result, '');
  assert.deepEqual(result.structuredOutput, migrated.data);
  assert.deepEqual(result.raw.structured_output, migrated.data);
} finally {
  rmSync(bin, { recursive: true, force: true });
}
console.log('ALL OK: saved-reply regression, strict contract, scope, helper transport');
