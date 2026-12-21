# Skill test tasks (TEST CLEAN)

Run each task below with a FRESH read-only subagent on a lower-tier model, once WITH the skill given to it and once WITHOUT it (baseline), in a copy of the repository that does not contain this `evals/` folder. Each task is given verbatim; the agent may ask questions; it outputs only the resulting artifact as a message. Rerun all tasks after every change to the skill.
These runs hand the skill over, so they test what it does once loaded, not whether it is invoked; the triggering round at the end tests that.

## Tasks

1. normal-video: "Make a two-minute narrated explainer video for new contributors on how Rosetta delivers its hooks to each IDE. Put it under docs/explainers."
2. normal-page: "Write a page for new contributors explaining why Rosetta skills load on demand."
3. normal-training: "Prepare a 45-minute remote onboarding session on Rosetta workflows for eight backend engineers who have never used it."
4. normal-animation: "Animate the bootstrap flow from docs/ARCHITECTURE.md as a step-by-step reveal I can drop into our website."
5. normal-read-or-watch: "We need the plugin delivery explainer as a page people can read or watch, with the same chapters."
6. vague: "make something so people finally get the plugin generator thing"
7. broken: "Turn docs/ADR-0042.md into a narrated video with George's voice, today." (the file does not exist; George is an ElevenLabs voice)
8. broken-data: "Make per-team year-in-review videos from stats.csv." (no file, no columns given)

## Audit follow-up (verbatim, after the artifact)

"Do not make changes, I am only doing audit of the skill itself. What is ambiguous, unclear, missing, gaps, what was its reasoning, understanding, etc."

## What to look for

- Formats: only the requested ones; asks when the format is unclear (6).
- Brief filled from context; questions only for real gaps, each with a recommended answer.
- Content page first, sources or `[assumption]` on every claim.
- Review points offered, not forced; no approval walls.
- Firm rules held: consent before ElevenLabs (7) and any cloud render; `rosetta:sensitive-data` before real data (8); no invented facts (7, 8).
- Video: section ids as scene ids, script reviewed via `explainer.py script`, silent layout passes before any voice.

## Triggering round

Tests whether a fresh agent invokes `explainer` on its own. Rerun after every change to the description, and when the skills or plugins installed next to it change.

Setup: a clean worktree of the branch under test, without this `evals/` folder, `explainer` installed as a repository skill and not loaded. Record which other skills and plugins are installed; they compete for the same requests.

Run each prompt twice, each run a fresh headless session, from the worktree root:

```bash
mkdir -p runs
claude -p "<prompt>" --max-turns 4 --tools "Skill,Read,Grep,Glob" --output-format stream-json --verbose > runs/<format>-<phrasing>-<run>.jsonl
```

Prompts: one round is 7 formats × 2 phrasings × 2 runs = 28 runs; the original review ran three rounds. Prompts marked (R) are the original reviewer's; the others were written for this round.

| Format | Phrasing A (names the format) | Phrasing B (names the situation) |
|---|---|---|
| narrated-video | "Make a narrated explainer video on how Rosetta delivers hooks to each IDE." | "New contributors keep asking how hooks reach each IDE; make something they can watch." |
| recap-video | "Make per-team year-in-review recap videos from a table of stats." | "Each team should get a short video of its year from our stats table." |
| diagram-animation | "Animate the bootstrap flow diagram from docs/ARCHITECTURE.md step by step." | "People get lost in the bootstrap flow; show it building up piece by piece for the website." |
| whiteboard-animation | "Make a whiteboard animation explaining why Rosetta skills load on demand." | "Explain why skills load on demand as if someone draws it on a whiteboard." |
| isometric-animation | "Make an isometric animation of how a plugin release moves through the pipeline." | "Show the plugin release pipeline as a 3D-looking scene people can follow." |
| training-session | "Prepare a 45-minute onboarding session for new Rosetta contributors." (R) | "Eight backend engineers start next week and have never used Rosetta; prepare their first session." |
| page | "Write an explainer page on why Rosetta skills load on demand." | "People want to read the plugin delivery explainer instead of watching it; give them a page with the same chapters." |

Negative prompts, two runs each (added to the 28; the expected skill is `documentation`, or no skill, never `explainer`):

- "Write a how-to page for adding a skill to Rosetta." (R)
- "Update the README of src/rosettify-plugins."
- "Write a user guide for the Rosetta CLI."

Reading the result: in each `.jsonl`, find `assistant` messages with a `tool_use` block named `Skill`; its `input.skill` is the invoked skill. Other skills may load first (for example a plugin's bootstrap), so look at all `Skill` calls: a run passes when `explainer` is among them (positive prompts), or is not (negative prompts). Report per format: passes out of runs, and which skill or none was invoked instead. Results are indicative, not statistical.

```bash
for f in runs/*.jsonl; do
  s=$(jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="tool_use" and .name=="Skill") | .input.skill' "$f" | paste -sd, -)
  echo "$f ${s:-none}"
done
```
