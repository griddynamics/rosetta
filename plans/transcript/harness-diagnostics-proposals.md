# transcript — what a harness-improving agent needs (proposals)

Job: an agent changes harness instructions (bootstrap, skills, workflows, agents, hooks) and must prove effect from session transcripts: cost, time, compliance, quality. Covered today: session/thread/turn rows, tokens by class, aggregates, facets/stats, gaps, failures, artifacts, skills/rules/hooks, dig/lookup.

## Gaps, by the question the agent must answer

| # | Question | Proposal | Value | Status vs approved reqs |
|---|---|---|---|---|
| P1 | Did the agent follow instruction X? (compliance lost last run) | `check` subcommand or `expect` param: caller-supplied assertions evaluated over the session — tool called / not called, file or path-class read, skill loaded, subagent spawned (by type), pattern in assistant text or tool input, ordering (A before B), count bounds, per thread or turn. Result per assertion: pass/fail/not-determinable + evidence refs. | Highest: turns "expected → observed → verdict" per changed line into one call | New |
| P2 | Where did context go? | Path classes: caller-supplied `path_classes` (pattern → class, e.g. instruction vs project vs plugin) applied to reads/tool output; per thread and turn: tool-output chars and estimated tokens by class and by tool; top context jumps: largest per-call context increases with the ref that caused them (the preceding tool result). | High: optimize-harness "read$/replay$" decomposition | Partly (read volume in 0063); class split + jumps new |
| P3 | Where did time go? | Time breakdown per thread/turn: model time (call durations / thinking ms / ttft where recorded), tool execution time (call→result), waiting on subagents (wait/poll calls), waiting on user (between final answer and next prompt), unexplained gaps; each gap labelled with what follows it (reasoning tokens of the next call → latency vs thinking). | High: "gaps > 60 s: latency vs thinking" | Gaps exist (0069); breakdown + labels new |
| P4 | Did the agent loop, retry or thrash? | Repetition signals: identical normalized calls repeated (count, refs); consecutive failures; same file edited/written N times (rewrites); polling loops (wait/sleep/status calls) with counts and timeout values. | High: rework, polling, rewrites in skill Metrics | New |
| P5 | Why did calls fail? | Failed calls grouped by normalized error signature (tool + first error line with numbers/paths masked), counts, first refs; permission denials and hook blocks as their own facets. | Medium-high | Failures counted (0073); grouping new |
| P6 | Did the human have to intervene? | Human-intervention events: interrupts, rejected tool calls, permission denials by user, questions asked to the user (AskUserQuestion / ask tools) with answers present, user messages mid-turn. | High: direct signal of harness misbehaviour and HITL load | Partly (injected inputs, origins); explicit events new |
| P7 | Was delegation efficient? | Per spawn: prompt size (words), fork/context mode, child first-call input/cached tokens, child re-reads of files the parent already read, child subtree totals (tokens, calls, wall time incl. descendants); files read by more than one thread. | High: phase cost, fork mode, E1 duplicate reads | Thread rows have parts; subtree rollups + cross-thread duplicates new |
| P8 | Did the agent keep its task ledger? | Plan/todo tracking: TodoWrite / update_plan / task tools — items created, completed, still open at end, status changes timeline. | Medium: Rosetta ledger rule compliance | New |
| P9 | Which instructions were loaded, when, at what cost, and by whom? | Instruction-load timeline per thread: ordered loads (skill, workflow/phase file, rule, agent definition, hook-injected context) with turn, ref, chars; duplicates; threads that never received bootstrap/hook context. | High: bootstrap-gap finding in skill; per-phase instruction cost | Skills/rules aggregated (0082); timeline + per-thread presence new |
| P10 | What did the session produce? | Outcome: net set of files created/modified/deleted (last op wins), final assistant message descriptor + ref per thread. | Medium | Partly (artifacts) |
| P11 | Did the change help (A/B)? | `compare` of two sessions: stats, facets, per-phase tokens and time deltas. | Medium: agent can diff two extracts itself | New; Could |

## Recommendation (pending advisor validation)
Must: P1, P2, P3, P4, P6, P7, P9. Should: P5, P8, P10. Could: P11 (defer).
Generic by construction: no Rosetta names hard-coded; path classes and assertions are caller data; tool roles come from per-agent tables.
