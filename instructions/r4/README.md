# rosetta-air experiment

Start with [one skill](skills/rosetta/SKILL.md) and a real task. No initialization, plugin, hook or generated files.

Open [the interactive visualizer](rosetta-shapes.html) locally in a browser to compare Rosetta r3 and rosetta-air with pstack, Centimane and Superpowers. Each example uses the same export task. The source links identify the versions and routes shown.

## Try it now

In a fresh session in your target project, give the agent the absolute path to this checkout’s `instructions/r4/skills/rosetta/SKILL.md` and ask it to follow the file. The agent needs read access to that directory. Use a session without the r3 bootstrap so the two instruction sets don't compete.

```text
Read <absolute path to SKILL.md> as Rosetta instructions for this task.
A $50 order is being charged shipping. Fix it. Include a trace.
```

For native skill discovery, place the [rosetta directory](skills/rosetta) with its references in your host's project skills folder. The other six folders are optional shortcuts. Keep them alongside `rosetta`, with their original names. Do not overwrite another installation. Hosts vary in command prefix, skill visibility and access to siblings. If shortcuts are isolated, give the task directly to the main skill.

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
