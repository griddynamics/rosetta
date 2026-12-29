# Guidance: OpenAI models

Entry: **what happens** · Root cause · Works · Does not work · Seen (model and effort, how often, date).

## Key points

- **Sends progress messages and waits in slices of seconds; every one replays the whole context.** Root cause: Codex's own prompt asks each agent for an update at least every 60 seconds and warns against longer waits. Works: in the PROMPT of the agent "ONE final answer, nobody reads updates", plus the exact waiting call to copy. Does not work: the same ban in the agent's file; a prohibition ("NEVER 1000 ms"). Seen: Terra, Sol; ban in the prompt 0 messages, in the file 15 to 29; prohibition ignored 290 of 293 times (2026-12).
- **Returns before the first edit, "not done".** Root cause: it ends its turn after the first reading and takes every exit that the text allows; it does so without any instructions too. Works: the caller sends the SAME agent on after every return, as often as it takes. Does not work: a sentence against giving up. Seen: Terra `high`, `xhigh`; sent on, all 13 full runs that ended by themselves were built (2026-12).
- **Many tiny steps in one growing thread.** Root cause: the model and Codex's own prompt, with every text tried; each call pays for the whole history again. Works: give it less to wait for, to repeat and to prove. Does not work: "few, large steps". Seen: Terra, 93 to 193 calls of 175 to 305 output tokens; replay 55 to 64% of the price (2026-12).
- **Builds whatever another agent demands, harmful demands too.** Root cause: it does not weigh a finding, also when told to judge each one. Works: limit at the SOURCE what a reviewer may demand. Does not work: "judge every finding, refuse what is too much". Seen: Terra, 62 of 64 findings taken, none refused (2026-12).
- **`high` is little thinking.** Root cause: an effort is a name, not an amount; `high` is the middle of the scale. Works: read the reasoning tokens in the log before you choose or blame an effort. Seen: reasoning tokens per call: Terra `medium` 9, `high` 26; Sol `high` 131 (2026-12).
- **Shortens a prompt that is only described.** Root cause: "pass on X, Y and Z" leaves the writing to it. Works: a block to COPY with places to fill. Seen: Terra, described: shortened in 5 of 9 runs; block: whole in 34 of 34 (2026-12).
- **Does not keep an order inside one call.** Root cause: it opens everything it is pointed to first. Works: a call of its own for the first thing, with nothing else in reach. Does not work: "write A BEFORE you open B". Seen: Sol `high`, 0 of 13 (2026-12).
