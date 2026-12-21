# rosetta-air experiment

Start with [one skill](skills/rosetta/SKILL.md) and a real task. Both local plugins use this same skills directory.

Open [the interactive visualizer](rosetta-shapes.html) locally in a browser to compare Rosetta r3 and rosetta-air with pstack, Centimane and Superpowers. Each example uses the same export task. The source links identify the versions and routes shown.

## Retest an existing Claude Code install

For the local marketplace pointing at this checkout, run `claude plugin update rosetta-air@rosetta-air-local` and start a fresh session in your test project. The installed version should be `0.5.0`. Reloading the previous cached copy may leave the old instructions active.

Try the [terminal-town replay](TRIALS.md#terminal-town-replay) with a plain prompt, then with the command alone followed by the goal. The [startup hook](hooks/hooks.json) only prints a routing reminder and the skill path. Check `/hooks` for SessionStart. If the host disables hooks, use the skill directly. Codex requires trust for plugin hooks.

On a new app with open choices, expect a short evidence line and recommendations about Git, a spec, planning, verification, debugging and tracking. Each should explain a benefit or why to defer it. Choose the recommended package, go lean or customize. “Just build it” skips optional setup for this task. “Never ask about setup here” remembers that preference privately. Neither skips verification or grants spending or publishing permission.

Existing projects reuse settled decisions. Routine fixes proceed directly. The read-only assessment uses Node 18+ to return the workspace and harness guides together with [preference](skills/rosetta/references/preferences.md) status. Without Node the agent reads both guides directly and discloses the missing lookup. Writes require explicit choices.

## Local install

Run one command from the root of the `rosetta` checkout on `r4-adam`. Check that `instructions/r4/skills` exists here if you have multiple clones. Each host manages its own plugin cache. Start a fresh session with the r3 bootstrap disabled.

**Codex**

```sh
codex plugin marketplace add "$PWD/instructions" && codex plugin add rosetta-air@rosetta-air-local
```

**Claude Code**

```sh
claude plugin install rosetta-air --marketplace "$PWD/instructions"
```

For one Claude Code session directly from the checkout, use `claude --plugin-dir "$PWD/instructions/r4"` instead. Try `/rosetta-air:rosetta-help`.

### Remove the plugin and its local marketplace

Run only the line for the host you used.

```sh
codex plugin remove rosetta-air@rosetta-air-local && codex plugin marketplace remove rosetta-air-local
claude plugin uninstall rosetta-air@rosetta-air-local && claude plugin marketplace remove rosetta-air-local
```

## Try without installing

In a fresh session in your target project, give the agent the absolute path to this checkout’s `instructions/r4/skills/rosetta/SKILL.md` and ask it to follow the file. The agent needs read access to that directory. Use a session without the r3 bootstrap so the two instruction sets don't compete.

```text
Read <absolute path to SKILL.md> as Rosetta instructions for this task.
A $50 order is being charged shipping. Fix it. Include a trace.
```

## What to ask

| Entry | Example |
|---|---|
| [rosetta](skills/rosetta/SKILL.md) | Fix checkout totals after a coupon expires. |
| [rosetta-explain](skills/rosetta-explain/SKILL.md) | Walk me through one refund from click to ledger. |
| [rosetta-plan](skills/rosetta-plan/SKILL.md) | Plan the provider migration. Preserve refund behavior. |
| [rosetta-review](skills/rosetta-review/SKILL.md) | Review my diff for duplicate refunds. |
| [rosetta-verify](skills/rosetta-verify/SKILL.md) | Prove two retries produce one refund. |
| [rosetta-create](skills/rosetta-create/SKILL.md) | Turn that check into a reusable verifier. |
| [rosetta-help](skills/rosetta-help/SKILL.md) | Why did my last review cost so much? |

Use ordinary language. “Quick”, “Standard” and “Thorough” steer depth. “Solo, no paid calls” limits expansion. “Include a trace” shows the route, check and work performed. You need none of these to start. Only host controls can enforce a spending limit.

[Implementation blog](IMPLEMENTATION-BLOG.md) · [Trial prompts](TRIALS.md) · [Original review](../../docs/reviews/R4-STRATEGIC-REVIEW.md)

## Find a capability in 0.5.0

Ask `/rosetta-help What can you do for QA?` to browse without setup. Or just describe the outcome. The seven commands share [23 playbooks](skills/rosetta/catalog.md). A small, clear fix can skip them. A feature with API tests can use two and share one fixture. You can also ask to use a named playbook directly in your request.

The [migration matrix](migration-notes/README.md) records where r3 knowledge went and what changed. The [visualiser](rosetta-shapes.html#rosetta-air/loops) lets you compare the same example with a label fix, a failed download or added API tests. Its counts illustrate playbook selection, not total file reads or cost.

Run `node --test instructions/r4/tests/local.test.mjs` from the checkout for the package, preference, routing inventory and migration checks. Only the maintainer tests and documentation refer back to r3.
