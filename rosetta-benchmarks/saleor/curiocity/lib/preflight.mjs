// L4 (restored operator duty): the in-session checks the operator made before T0 (/model,
// /hooks, /sandbox, /context, / menu), automated deterministically from the method's own
// files -- WITHOUT running `claude`. Pure, side-effect-free (reads only); safe to import
// from a test (unlike setup.mjs, which runs its real pipeline as a module-level side effect
// the moment it is imported).
//
// What this covers and what it cannot: see each function's own doc comment. Checks that
// genuinely need an interactive session (whether the method is "active", whether `/skills`
// or `/hooks` list only the method's own items, whether `/` shows `coding-flow`) are NOT
// covered here -- there is nothing to automate them against before the agent's first
// message, and lib/report.mjs's fillPreflight() records that explicitly rather than
// guessing a result.
//
// No dependencies (D6).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The cell's pinned effort: S-CC-06 is Sonnet 5.5 at Medium effort. */
export const REQUIRED_EFFORT = 'medium';

/** `effortLevel` as written in the method config dir's settings.json, or `null` when the
 *  file or the field cannot be read. */
function effectiveEffort(settings) {
  return settings.env?.CLAUDE_CODE_EFFORT_LEVEL ?? settings.effortLevel ?? null;
}

export function readEffortLevel(claudeConfigDir) {
  try {
    const settings = JSON.parse(readFileSync(join(claudeConfigDir, 'settings.json'), 'utf8'));
    return effectiveEffort(settings);
  } catch {
    return null;
  }
}

/** `/model` + effort, read from the method config dir's settings.json (the same file the
 *  real session reads at launch) instead of asking the session. True only when `model` is set
 *  and not "auto" AND `effortLevel` is exactly "medium" (the cell's effort; "high", "auto" or
 *  a missing value all fail). */
export function preflightModelEffortOk(claudeConfigDir) {
  try {
    const settings = JSON.parse(readFileSync(join(claudeConfigDir, 'settings.json'), 'utf8'));
    const model = settings.model;
    return Boolean(model) && model !== 'auto' && effectiveEffort(settings) === REQUIRED_EFFORT;
  } catch {
    return false;
  }
}

/** Full-access mode, read from the agent's own launch profile (curiocity.json's
 *  `codingagents["claude-code"].args`) instead of asking the session: true when
 *  `--dangerously-skip-permissions` is one of the launch args. `curiocityDir` is the folder
 *  holding `curiocity.json` (setup.mjs's own directory in production). */
export function preflightFullAccessOk(curiocityDir) {
  try {
    const curiocityJson = JSON.parse(readFileSync(join(curiocityDir, 'curiocity.json'), 'utf8'));
    const args = (curiocityJson.codingagents && curiocityJson.codingagents['claude-code'] && curiocityJson.codingagents['claude-code'].args) || [];
    return args.includes('--dangerously-skip-permissions');
  } catch {
    return false;
  }
}

/** `/sandbox`, read from settings.json's `sandbox.enabled` instead of asking the session.
 *  Returns `null` (unknown, not "on") when the field itself could not be read, so a caller
 *  never reports a false "off". */
export function preflightSandboxOff(claudeConfigDir) {
  try {
    const settings = JSON.parse(readFileSync(join(claudeConfigDir, 'settings.json'), 'utf8'));
    if (!settings.sandbox || typeof settings.sandbox.enabled !== 'boolean') return null;
    return settings.sandbox.enabled === false;
  } catch {
    return null;
  }
}
