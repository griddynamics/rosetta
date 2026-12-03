# Skill test tasks (TEST CLEAN)

Run each task with a FRESH read-only subagent on a lower-tier model, once WITH the skill and once WITHOUT it (baseline), in a copy of the repository that does not contain this `evals/` folder. Each task is given verbatim; the agent may ask questions; it outputs only the resulting artifact as a message. Rerun all tasks after every change to the skill.

## Tasks

1. normal-video: "Make a two-minute narrated explainer video for new contributors on how Rosetta delivers its hooks to each IDE. Put it under docs/explainers."
2. normal-page: "Write a how-to page for external contributors: adding a new skill to Rosetta core, from the file to the PR."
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
