# Transcript format reference

Session-log formats of Claude Code, Codex CLI, GitHub Copilot and Cursor, as cited by `docs/requirements/rosettify/TRANSCRIPT.md` (`[claude §n]`, `[codex §n]`, `[copilot S1 §n]`, `[copilot S4 §n]`, `[cursor §n]`, `[oracle-qa]`). Only key names, record types, counts and shapes; no content.
Labels: **[F]** fact from a local full scan (macOS, 2026-12-07); **[A]** assumption or inference; **[U]** unverified. Counts are from that one machine.
Where "Corrections (oracle-qa)" differs from a profile section, the Corrections section wins.

## claude

Scan **[F]**: 705 `.jsonl` files = 122 main (107,658 lines, 308 MB) + 583 subagent (123,152 lines, 769 MB); 0 malformed lines, 0 truncated last lines, every file ends with `\n`. Versions 2.1.299 to 2.1.337 (field set drifts, see §12). Entry points: `cli` 130k records, `claude-desktop` 10.8k.
### §1 Locations and layout
| Item | Fact |
|---|---|
| Main | `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl`; `<session-id>` = UUID = `sessionId` in all user/assistant records **[F]** (0 mismatches in 122 files) |
| encoded-cwd | cwd with `/` replaced by `-` (leading `-`). **[F]** none of 11 dirs contains `.` or `_`. **[U]** whether `.`, `_` or spaces are also replaced |
| Session sibling dir | `<encoded-cwd>/<session-id>/` for 35 sessions (all have `subagents/`); 33 have `tool-results/`; 39 have `custom-title.json` (`{customTitle}`) **[F]** |
| Subagent | `<session-id>/subagents/agent-<agentId>.jsonl` + `agent-<agentId>.meta.json` (583 + 583) + 6 `agent-<agentId>.prefix.json` (keys `v,by,state,outlines`) **[F]** |
| Flat nesting | Nested subagents (spawnDepth 1: 524, 2: 56, 3: 3) sit in the SAME `<session-id>/subagents/` dir (59/59 parents in the same dir); no sub-sub dirs **[F]** |
| tool-results | `<session-id>/tool-results/toolu_<toolUseId>.txt` (247 files, median 40 KB, max 6.0 MB), `<random>.txt`, `webfetch-<epochms>-<rand>.pdf` (15). Linked from the tool_result: content starts `<persisted-output>` (52 main + 222 sub) and `toolUseResult.persistedOutputPath` + `persistedOutputSize` (Bash: 51 main, 188 sub) **[F]** |
| Other | `<encoded-cwd>/sessions-index.json` (1 file, `{version,entries[],originalPath}`, 4 entries, legacy-looking); `<encoded-cwd>/memory/MEMORY.md`. Async-agent `toolUseResult.outputFile` and `backgroundOutputPath` point to a temp `tasks/<id>.output` OUTSIDE the projects store **[F]** |
| meta.json keys | always `agentType, description, spawnDepth, toolUseId`; usually `finished, isBuiltIn, requestNonInteractive, requestShape, model, pickedEffortModel`; sometimes `launchedWithDefaults, modelNotNamed, effort`. `finished` true 549, absent 34. `requestShape` background 561, foreground 14, absent 8 **[F]** |
| agentType (meta) | general-purpose 207, rosetta:engineer 161, rosetta:reviewer 107, rosetta:researcher 22, rosetta:validator 21, web-fetch 14, rosetta:discoverer 11, rosetta:architect 10, rosetta:prompt-engineer 8, others **[F]** |
| Sub to parent call | `meta.toolUseId` = `tool_use.id` of an `Agent` tool_use: 524 in the main file, 59 in another subagent file of the same dir; 583/583 resolved **[F]** |
| Sub ids | `agentId` in each sub record = filename `agent-<agentId>` (583/583); `sessionId` = parent session id (583/583); `isSidechain` true on all 90,321 sub records; first record is a `user` with `parentUuid` null (583/583) **[F]** |
| Parent to sub | Parent `Agent` tool_result `toolUseResult.agentId` (keys `agentId,description,isAsync,outputFile,prompt,resolvedModel,status,canContinueAgent,canReadOutputFile`; 4 sync/final ones add `agentType,content,toolStats,toolsUsed,totalDurationMs,totalTokens,handback,handbackReport`) **[F]**; also hook `SubagentStart` async_hook_response (538) |
| Resume / continuation | No `sessionId` change inside a file. 6 main-file pairs share 739 `uuid`s (records copied across files = resume/fork); 82 uuids shared by 3 subagent files (fork agents, querySource `agent:builtin:fork`). No main/sub sharing. Dedupe copies by `uuid` **[F]**; exact resume/fork mechanism **[U]** |
| Compaction | stays in the same file (4 `compact_boundary`, see §5) |
| OS differences | **[U]** only macOS present. `docs/hooks/claude-code.md` states `transcript_path` is in the hook payload and `agent_transcript_path` on SubagentStop |

### §2 Record taxonomy
Discriminator: top-level `type`; for `system` also `subtype`. M = main, S = subagent. **[F]**

| Group | type[/subtype] (count) | uuid | Note |
|---|---|---|---|
| M | assistant 21,585; attachment 13,833; user 12,516 | yes | assistant: one record per content block (§5) |
| M | system/turn_duration 1,833; stop_hook_summary 181; local_command 19; scheduled_task_fire 15; informational 5; compact_boundary 4; agents_killed 1 | yes | turn_duration `durationMs, messageCount`; compact_boundary `compactMetadata, logicalParentUuid` |
| M | api-request 9,405 (`id`); api-request-blob 7,759 (`hash`); api-request-shape 139; api-request-route 307 | no | noise; blob = full request message copies |
| M | queue-operation 6,025 (enqueue 3016, remove 1557, dequeue 1413, popAll 39); last-prompt 5,378 (`leafUuid`, `lastPrompt`) | no | |
| M | atis-latch 5,124; mode 4,759 (`normal`); permission-mode 4,508 (`auto`); ai-title 4,392; session-owner 4,078 (`accountUuid, organizationUuid`); pr-link 1,739 (`prNumber, prUrl, prRepository`); custom-title 709; tools-used 555; agent-name 539; isolation-latch 44 | no | state records |
| M | file-history-snapshot 1,587; file-history-delta 345 | no | file backup tracking |
| M | cost-state 274 (99 files) | no | `totalCostUSD, totalAPIDuration, totalToolDuration, totalLinesAdded/Removed, totalDuration, startTime, modelUsage` |
| S | assistant 45,432; user 29,422; attachment 15,387 (583 files) | yes | |
| S | api-request 23,880; api-request-blob 8,326; api-request-shape 705 (575 files) | no | |

Sub files hold NO system, queue-operation, last-prompt, mode, title or cost records. Main-only meta records have no `uuid`/`parentUuid`/`timestamp` (except queue-operation, pr-link, file-history-delta, api-request-shape, which carry a timestamp). First record of a main file: `last-prompt` 60, `queue-operation` 55, `custom-title` 5, `mode` 2 **[F]**.

Common keys (user/assistant/attachment/system): `parentUuid, isSidechain, type, uuid, timestamp, userType, entrypoint, cwd, sessionId, version, gitBranch`; sub add `agentId`; optional `slug`, `session_id` **[F]**. Per type **[F]**:
- assistant: `message, requestId`, plus `effort, advisorModel, requestedModel, apiBlockIndex, madeBy, thinkingDurationMs, toolInputStreamMs, attributionSkill/Plugin/McpServer/McpTool` (sub `attributionAgent`); error cases `isApiErrorMessage, error, apiError*` (M 19, S 27).
- user: `message, promptId, toolUseResult, sourceToolAssistantUUID, sourceToolUseID, permissionDecision, isMeta, isCompactSummary, origin, promptSource, turnOrigin, turnPosition, interruptedMessageId, toolDenialKind, mcpMeta`, and more.
- attachment: `attachment{type,...}`, `rendered, renderedRole`.

Content blocks **[F]**: assistant `message.content` holds exactly 1 block per record: tool_use 9647 / 27290, thinking 7663 / 15967, text 3958 / 1632, server_tool_use 171 / 279, advisor_tool_result 146 / 264 (M / S). User `message.content` is a str (M 2628 / S 1636) or a list of tool_result (9646 / 27289) or text (242 / 499). `tool_result.content`: str, or list of `text`, `tool_reference`, `image`. tool_use extra key `caller`. 45 distinct `attachment.type` values (§8, §9).
### §3/4 Entry identity, parent links, turns
| Item | Fact |
|---|---|
| Unique id | `uuid` on user/assistant/attachment/system only; 0 duplicates inside any file. 19 other types have none (use file + line). `message.id` (`msg_...`; 18 records hash-like) and `requestId` (`req_...`) identify the API response, NOT the record **[F]** |
| Parent link | `parentUuid`; null only on the first sub user record (583) and main attachment 120, system 4 (compact_boundary), user 2. `compact_boundary.logicalParentUuid`; `last-prompt.leafUuid`. `sourceToolAssistantUUID` (tool_result to issuing assistant record, 36,933), `sourceToolUseID` (meta user to tool_use; 147 M / 476 S) **[F]** |
| Sidechain | `isSidechain` false on all 49,996 main records, true on all 90,321 sub records **[F]** |
| Prompt boundary | **[F]** human prompt = `type=user`, content str or text list (not tool_result), `isMeta` not true, `origin.kind=="human"` with `promptSource` typed 919 / sdk 170 / queued 48 / suggestion_accepted 17. `turnOrigin` (human 1139, peer 583, task_notification 310, system 69, scheduled 48, auto_continuation 1) and `turnPosition {promptIndex,turnIndex}` only in about 2.1.32x+. Older records have no `origin`/`promptSource`. `promptId` groups all records of one prompt |
| Tool result | `user` with a tool_result list AND `toolUseResult` (9646 M / 26,828 S) and `sourceToolAssistantUUID`; 459 S tool_results lack `toolUseResult` **[F]** |
| Injected/meta | `isMeta:true` (M 881 / S 1529); `origin.kind` peer (584, from SendMessage: `origin.body/from/handbackReportText`), task-notification (534), plugin (69); local-command tag strings; `<system-reminder>` strings (44 M, 597 S) **[F]** |
| Queued prompts | `queue-operation` (text in `content`) AND `attachment.type=queued_command` (M 942, S 595; keys `commandMode, humanTurn, isMeta, origin, prompt, typed, ...`). `typed`/`prompt` hold prompt text. Treat `humanTurn:true` as a human turn **[A: from key names and counts]** |
| Turn end | `system/turn_duration` (1,833, main only): `durationMs` p50 21 s, p90 298 s, max 153,474,451 ms (idle included); `messageCount`; `pendingBackgroundAgentCount` (883) **[F]** |
| Stop reason | `message.stop_reason`: tool_use 63,706, end_turn 3,088, stop_sequence 46 (model `<synthetic>`), null 177 (cut stream). end_turn ends an agent turn **[F]** |

### §5 Model calls, context, compaction
| Item | Fact |
|---|---|
| Records per call | One assistant record per content block. Grouped by `message.id` within a file: 34,389 groups, each with exactly 1 `requestId`; sizes 1 (9,637), 2 (19,675), 3 (3,779), 4 (645), up to 14. `apiBlockIndex` = block position; `stop_reason` repeated **[F]** |
| Usage | `message.usage` on every assistant record: `input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens, cache_creation{ephemeral_1h_input_tokens,ephemeral_5m_input_tokens}, output_tokens_details{thinking_tokens}, server_tool_use{web_fetch_requests,web_search_requests}, service_tier, inference_geo, speed, iterations[], fallback_credit` **[F]** |
| Dedupe | Of 24,752 multi-record groups, usage identical in 24,675, differs in 77 (first record has smaller `output_tokens`). Rule: take the LAST record of a group; do NOT sum across records **[F]**. message.id repeats across files beyond uuid copies **[U]** |
| Context per call | **[A]** `input_tokens + cache_read_input_tokens + cache_creation_input_tokens` of the group's final record. Observed main p50 299k, p90 652k, max 1.80M; sub p50 130k, p90 279k, max 894k |
| iterations | items `type, input_tokens, output_tokens, cache_*`; `[message]` 64,925; `[message, advisor_message, message]` 1,935 (advisor sub-call tokens inside) **[F]** |
| Model id | `message.model`: claude-opus-5-5 41,157; claude-sonnet-5-5 21,427; claude-sonnet-5 1,918; claude-haiku-5-5 1,226; claude-fable-5-2 1,138; claude-opus-4-8 105; `<synthetic>` 46. Also `requestedModel`, `advisorModel`, `effort` **[F]** |
| Compaction | `system/compact_boundary` (4, all `trigger: manual`): `compactMetadata{trigger, preTokens, postTokens, durationMs, ...}`; pre/post e.g. 698,088/17,706 and 962,606/32,919. Followed by a `user` with `isCompactSummary:true`. PreCompact/PostCompact hooks not seen as records **[F]** |
| Cost | `cost-state` (274, main only): cumulative; take the last per file **[F]** |
| API errors | `isApiErrorMessage` + `error`/`apiError*` (19 M, 27 S); model `<synthetic>` on 46 `stop_sequence` records **[F]** |

### §6 Timing
- `timestamp` on user/assistant/attachment/system + 4 meta types: ISO-8601 UTC `YYYY-MM-DDTHH:MM:SS.mmmZ` in 182,471/182,471 values **[F]**.
- `durationMs`: `system/turn_duration`, `attachment.hook_success` (p50 65 ms, max 755), `compactMetadata`, WebFetch `toolUseResult` **[F]**. `thinkingDurationMs` (M 7,298 / S 15,863), `toolInputStreamMs`, `sentAtMs` (369); Agent `toolUseResult.totalDurationMs` (4); WebSearch `durationSeconds`; cost-state totals **[F]**.
- No general per-tool duration: timestamp(tool_result) minus timestamp(tool_use record) **[A]**.
### §7 Tool calls
Linkage **[F]**: assistant `tool_use {id, name, input, caller}` to user `tool_result {tool_use_id, content, is_error}`; the user record also has `toolUseResult` (tool-specific) and `sourceToolAssistantUUID`. `is_error`: M true 211 / false 6,431 / absent 3,004; S true 807 / false 20,727 / absent 5,780. Denials: `toolDenialKind` (M 52, S 32), `permissionDecision {decision, source}`.

Tool names and input keys, count M / S **[F]**: Bash 9,984 / 24,896 (`command, description, timeout, run_in_background`); Read 632 / 2,670 (`file_path, offset, limit, pages, allow_large`); Edit 1,218 / 1,284 (`file_path, old_string, new_string, replace_all`; 15 use `new_str`); Write 372 / 435 (`file_path, content`); Agent 645 / 101 (`description, prompt, subagent_type, model, run_in_background, effort, isolation`); Skill 263 / 845 (`skill, args`); SendMessage 617 / 42 (`to, message, summary, ...`); WebSearch 9 / 817 (`query`); WebFetch 1 / 768 (`url, prompt, offset`); Monitor 56 / 516 (`command, description, timeout_ms, persistent`); ToolSearch 94 / 141; TaskStop 52 / 77 (`task_id`); SubagentHandback 0 / 755 (`message`); main only: AskUserQuestion 200 (`questions`), `mcp__ccd_turn__update_plan` / `wrap_up` 295 / 113, CronCreate 5, CronDelete 10, ScheduleWakeup 9, TaskCreate 7, TaskUpdate 8, SendUserFile 4, Artifact 4; `mcp__<server>__<tool>` ~25 M (server may be a UUID). Not seen: Glob, Grep, NotebookEdit, Task. Odd names: `bash` (26 S), `Advisor` 1, `bash_placeholder` 1.

Artifacts **[F]**: Read `file_path` -> `toolUseResult.file{content,base64?}`; Write -> `{filePath, content, originalFile, structuredPatch}`; Edit -> `{filePath, oldString, newString, structuredPatch, ...}`; Bash -> `{stdout, stderr, interrupted, ...}` plus optional `bashEditDiff{files[].hunks, changedFiles[]}` (harness-detected shell edits; M 927+, S 4,167+), `gitOperation`, `persistedOutputPath/Size`, `backgroundTaskId`; attachment `edited_text_file` (external edits, M 241, S 213); WebFetch -> `{url, code, bytes, durationMs, result}`; WebSearch -> `{query, results, searchCount, durationSeconds}`; Agent -> `{agentId, status, isAsync, outputFile, resolvedModel}`; Skill -> `{commandName, success, allowedTools?}`. Other shell artifacts need command parsing **[A]**; `bashEditDiff.changedFiles` and `persistedOutputPath` are the reliable signals.
`attribution*` fields name the skill/plugin/agent a call is attributed to **[F]**; exact semantics **[U]**.
### §8 Skills, rules, instructions
| Mechanism | Appearance **[F]** |
|---|---|
| Skill invoked | `tool_use name=Skill input.skill`; tool_result str; then a meta `user` record with `isMeta:true`, `sourceToolUseID`, text starting `Base directory for this skill` (M 144 + 9 without ID, S 476) = skill body. Slash commands: user str `<command-name>`/`<command-message>` (14 M); `origin.kind=plugin` (69) |
| Skill listing | attachment `skill_listing {content, names[], skillCount, isInitial}` (M 195, S 576); `skill_mention` (17); `invoked_skills` (3; re-injection after compaction **[A]**) |
| Agent listing | attachment `agent_listing_delta` (M 126, S 643) |
| CLAUDE.md / rules | attachment `instructions {files, changed, reason}` (M 111, S 550); `nested_memory` (M 2, S 7); `file` / `compact_file_reference` |
| Hook context | attachment `hook_additional_context {content, hookEvent, hookName, toolUseID}` (M 481, S 651); `session_context` (M 108, S 575) |
| Other | `total_tokens_reminder`, `silent_turn_reminder`, `task_reminder`, `date`, `environment`, `model`, `deferred_tools_delta/record`, `mcp_instructions_delta`, ...; `prompt_snapshot {systemPrompt[], tools[]}` (M 214, S 1,149) = noise |

### §9 Hooks
| Evidence | Count **[F]** |
|---|---|
| attachment `hook_success {hookName, hookEvent, command, exitCode, durationMs, stdout, stderr, content, toolUseID}` | M 829, S 651 (exitCode 0 in all). `hookName` = `<Event>:<matcher>`: PostToolUse:Bash 702, SessionStart:startup 453, PostToolUse:WebSearch/WebFetch 59 each, ... |
| attachment `hook_additional_context` | M 481, S 651 (PostToolUse 359+635, SessionStart 116, PostToolUseFailure 6+19) |
| attachment `async_hook_response {hookEvent, hookName, pluginId, command, exitCode, processId, stdout, stderr, response, toolName}` | M 3,570: PostToolUse 2,878, SubagentStart 538, SessionStart 116, PostToolUseFailure 38 |
| attachment `hook_cancelled` | S 1 |
| system `stop_hook_summary {hookCount, hookInfos[{command}], hookErrors, hookAdditionalContext, preventedContinuation, stopReason, ...}` | M 181 (Stop hooks) |
| Not seen as records | PreToolUse, SubagentStop, UserPromptSubmit (**[U]** whether they produce none) |

### §10 Large fields
Words; p50/p90 from up to 3,000 sampled values per path, max exact **[F]**.

| Field | n | MB | p50 | p90 | max | >100w |
|---|---|---|---|---|---|---|
| user tool_result content | 34,705 | 119.5 | 83 | 1,062 | 21,646 | 53% |
| `toolUseResult.stdout` | 26,688 | 91.8 | 98 | 1,005 | 5,271 | 55% |
| `attachment.rendered[].content` | 17,209 | 42.7 | 60 | 921 | 6,072 | 39% |
| `toolUseResult.file.content` | 1,949 | 25.0 | 819 | 4,691 | 20,144 | 90% |
| Bash `input.command` | 28,208 | 22.2 | 28 | 159 | 12,011 | 15% |
| `structuredPatch` lines / `bashEditDiff` lines | 31k / 311k | 3.1 / 18.5 | 9 / 4 | 35 / 20 | 532 / 2,901 | |

Also over 100 words at p50 or p90 **[F]**: attachment `tools[].description` (21.7 MB), user string prompts (max 14,212), Write `input.content` (p50 347), SendMessage `input.message` (p50 386), `origin.body` / `handbackReportText` (p50 593 / 525). Thinking text mostly empty (p90 38).
### §11 Noise
Bytes, total 1.077 GB **[F]**: `api-request-blob` 32 MB M + 65 MB S (full request copies, duplicate of the conversation); `api-request` 17 + 44 MB; `api-request-shape` 13.6 + 38 MB; assistant `thinking.signature` 60.6 MB (23,630 blocks, opaque); attachment `prompt_snapshot`, `deferred_tools_*`, tool schemas tens of MB; base64 `file.base64` / image `source.data` 18.3 MB (90 images); `advisor_tool_result.content.encrypted_content` 1.9 MB; file-history-snapshot / delta 2.5 / 0.16 MB; queue-operation 5.0 MB; repeated per-record ids and state records 0.4 to 2.4 MB each.
### §12 Errors and anomalies
- 0 malformed lines, 0 truncated last lines, 0 empty files, 0 duplicate uuid within a file **[F]**.
- Field drift 2.1.299 to 2.1.337: `origin`, `promptSource`, `turnOrigin`, `turnPosition`, `api-request*`, `iterations`, `madeBy` missing in older records; treat all as optional **[F]**.
- 77 groups with differing usage; 177 `stop_reason` null; 10 records without `requestId`; 18 hash-like `message.id` **[F]**.
- `queue-operation.content` and `queued_command.prompt/typed` hold raw user text; `session-owner` holds account/org ids **[F]**.
- Same uuids in several main files (6 pairs, 739 uuids) and 3 subagent files (82) **[F]**. 34 of 583 subagents lack `finished` (likely aborted **[A]**).
- **[U]** Windows/Linux layouts; resume/fork semantics beyond uuid sharing; cwd encoding of non-`/` characters; meaning of `attribution*`, `madeBy`, `atis-latch`, `isolation-latch`, `wire*`; rare tool result shapes; thinking emptiness beyond a 30-file sample; other `~/.claude/` dirs not examined.
### §13 Sample shapes
**[F]** Small sessions: 16-17 lines, 6-30 KB, 0 subagents. Medium: 1.7k-2.9k lines, 7-8 MB main, 2-11 subagents. Largest local session: 98 files (main + 97 subagents, depth 1-3), 16.6 MB main + 167.3 MB subagents, about 184 MB. Largest main file: 8,995 lines, 18.4 MB, 90 subagents totalling 145.0 MB. 35 of 122 sessions have a `subagents/` dir.

## codex

Scan **[F]**: all `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`: 454 files, 126,016 lines, 588 MB, 0 malformed, 0 truncated. 437 thread ids, 327 sessions (by `session_meta.session_id`, fallback `id`): 289 single-thread, 38 multi-thread. 260 root, 194 subagent files. cli_version 0.98.0 to 0.174.0. No `~/.codex/archived_sessions`; eval-copy layout **[U]**.
### §1 Locations and layout
| Item | Evidence |
|---|---|
| Path | `~/.codex/sessions/YYYY/MM/DD/rollout-<local-ts>-<thread-id>.jsonl`; date dir = local start time **[F]** |
| Other filename shape | 17 files `rollout-<ts>-<session-id>_<other-id>.jsonl`; 2nd id is NOT `session_meta.id` **[F]**; its meaning **[U]** |
| One file = one thread | `session_meta.id` = filename id in 437/454 **[F]** |
| Thread spans files | 8 thread ids have >1 file; 15 files carry `session_meta.history_base {thread_id, end_ordinal_exclusive, end_byte_offset}` with `thread_id` = own id; the next file's `ordinal` starts at `end_ordinal_exclusive`. `history_mode` `paginated` 451, absent 3 **[F]** |
| Root vs child | child `source = {"subagent":{"thread_spawn":{...}}}` 157 or `{"subagent":{"other":"guardian"}}` 37; root `source` string `cli` 183, `vscode` 71, `exec` 6 **[F]** |
| Child link keys | `parent_thread_id` (125 files; 125/125 resolve to a local file), `forked_from_id` (70), `session_id` (= root's for 110/125 children), `agent_role` (117), `agent_nickname` (157), `agent_path` (37, depth 2 like `/root/<task_name>`), `thread_source` (`subagent` 144, `user` 121, `guardian_review` 15, `agent_created_thread` 4, absent 170), `subagent_history_start_ordinal` (174), `multi_agent_version` (`v1`/`v2`/`disabled`) **[F]** |
| All rollouts of a session | File-only: read `session_meta` (line 0) of every file, group by `session_id` or `id`; children via `parent_thread_id`. Or `~/.codex/state_5.sqlite` `threads` (616 rows) + `thread_spawn_edges(parent_thread_id, child_thread_id, status)` (273). DB has more threads than files: some rollouts are gone **[F, A]** |
| Spawn output | `spawn_agent` output JSON `agent_id`, `nickname` (129) or `task_name` (40); item `SubAgentActivity {agent_path, agent_thread_id, kind}`, `CollabAgentToolCall {sender_thread_id, receiver_thread_ids, ...}` **[F]** |
| Resume / continuation | history-base continuation (above) **[F]**. 46 roots with `forked_from_id` (user fork/resume); whether a resume appends to the same file **[U]**. A 2nd `session_meta` in 18 files has `id` = first's `forked_from_id` (copied parent meta) **[F]** |
| Fork copies | In fork children (70 files) 365 of 460 `task_started` turn_ids also exist in the parent; inherited records are written in a burst with the child's creation timestamp (268 records) **[F]**. `token_usage_record` NOT copied, `token_count` copied **[F, inferred]** |
| `subagent_history_start_ordinal` | In 156 of 174 child files = total line count (no record at/after it); in 18 it points inside the file at the first own record (marker `event_msg:thread_settings_applied`). Boundary for the 156 **[U]**; heuristic: shared creation timestamp and parent turn_ids **[A]** |
| Other stores | `~/.codex/thread_history_1.sqlite` `thread_turns`, `thread_items` (key thread_id, turn_id, item_id; `rollout_ordinal`); `~/.codex/history.jsonl` prompt history `{session_id, ts, text}` **[F]** |

Threads per session: {1: 289, 2: 21, 3: 8, 4: 2, 5: 3, 6–8: 1 each, 38: 1} **[F]**.
### §2 Record taxonomy
Top-level keys: `timestamp` (ISO ms `Z`, all), `type`, `payload`; `ordinal` (451/454 files; from 0 in 436, offset in 15 continuation files); `metadata` on 687 messages **[F]**.

| type : payload.type (records) | key payload fields |
|---|---|
| event_msg:item_completed (21,964) | thread_id, turn_id, item, completed_at_ms, started_at_ms (4,940) |
| event_msg:token_count (20,684) | info (null 149), rate_limits |
| response_item:function_call (16,831) / function_call_output (16,839) | name, arguments (JSON string), call_id, namespace (836) / output, call_id |
| response_item:custom_tool_call / _output (3,987 each) | name, input (raw string), call_id / output (str or list) |
| response_item:message (13,836); reasoning (13,601) | role, content[], phase / summary, encrypted_content, content |
| turn_context (5,235) | cwd, model, effort, collaboration_mode, turn_id (4,651), root_turn_id |
| event_msg:task_started (2,798); task_complete (2,377); turn_aborted (360) | turn_id, model_context_window, started_at / completed_at, duration_ms, time_to_first_token_ms, error (3) / reason (`interrupted` 359, `replaced` 1) |
| token_usage_record (1,260) | thread_id, turn_id, session_id, response_id, usage, turn_token_usage, thread_token_usage, model (37) |
| session_meta (472) | id, cwd, originator, cli_version, source, base_instructions, session_id, history_mode, parent/fork keys (§1) |
| event_msg:thread_settings_applied (595); world_state (269) | thread_settings / full (true 178, false 91), state{} |
| response_item:web_search_call (440) | status, action |
| response_item:agent_message (181); inter_agent_communication_metadata (179) | author, recipient (agent paths), content[] / trigger_turn |
| compacted (56) | message, replacement_history, window ids, latest_token_usage_record |
| rare | event_msg:agent_message 16, additional_tools 14, tool_search_call/_output 13/13, event_msg:user_message 4, thread_goal_updated 2, retained_context:verified_answer 2, response_item:compaction 1 |

Nested **[F]**: `message.content[]` `input_text` 11,234, `output_text` 8,357, `input_image` 15; `agent_message.content[]` `input_text`, `encrypted_content`. `item_completed.item.type`: AgentMessage 9,006; Reasoning 4,748; UserMessage 2,932; CommandExecution 2,866; FileChange 1,108; McpToolCall 397; ImageView 261; WebSearch 249; SubAgentActivity 168; Extension 108; ContextCompaction 55; CollabAgentToolCall 38; Plan 21; FunctionCallOutput 6; HookPrompt 1.
### §3 Entry identity
- Line number: always unique in a file **[F]**.
- `ordinal`: sequential per record in 436 files; equals state-db `rollout_ordinal`. Best entry id: key (thread id, ordinal) **[F]**.
- `call_id` joins call to output (20,816 matched, 5 outputs without call, 2 calls without output) **[F]**.
- `response_item.id` only on a subset; `item_completed.item.id` + `turn_id` + `thread_id` on all 21,964; `response_id` only in `token_usage_record` and `compacted` **[F]**.
- `turn_id` on turn events, items, usage records, optional `turn_context`, and `payload.internal_chat_message_metadata_passthrough.turn_id` on most response items **[F]**.
- Fork children: inherited records keep the parent's turn_id/ordinal; drop the copied prefix or accept duplicates **[F, A]**.
### §4 Turns
- Boundaries: `event_msg:task_started` (2,798; `collaboration_mode_kind` default 2,754 / plan 44) ... `task_complete` (2,377) or `turn_aborted` (360); ~60 turns without end **[F]**.
- Newer: `root_turn_id` (child turn -> root turn), `turn_attribution{turn_id, turn_trigger, ...}` (117) **[F]**.
- Real prompts: `item_completed UserMessage` (2,932) is the clean list; `response_item:message role=user` without a leading `<tag>` (7,766 items); `event_msg:user_message` only 4 **[F]**.
- Injected user messages (leading tag): `environment_context` 513, `turn_aborted` 278, `subagent_notification` 217, `recommended_plugins` 27, `skill` 22, others **[F]**. Injected developer messages: `permissions` 508, `collaboration_mode` 342, `skills_instructions` 337, `apps_instructions` 161, `plugins_instructions` 125, `multi_agent_mode` 120, ... **[F]**.
- Assistant `phase`: `commentary` 5,984, `final_answer` 2,366 **[F]**.
- Subagent trigger: `inter_agent_communication_metadata{trigger_turn}` follows an `agent_message` **[F]**; meaning of `trigger_turn` **[U]**.
### §5 Model calls and context
| Item | Evidence |
|---|---|
| `token_usage_record` | 1,260 records, 79 files, cli >= 0.153.0 only. One per model call (`response_id`); `usage` = this call; `turn_token_usage`, `thread_token_usage` cumulative; keys `input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens` **[F]** |
| `token_count` | 20,684 events; `info{total_token_usage, last_token_usage, model_context_window[, last_usage_includes_reasoning]}`; 45 older lack `cache_write_input_tokens`. 4,408 of 20,535 non-null events repeat the previous `total_token_usage`. Copied into fork children **[F]** |
| Which to use | `token_usage_record` when present; else `token_count` deduped by change of `total_token_usage` (use `last_token_usage`), skipping the fork prefix **[A]** |
| Context window | `model_context_window` 258,400 / 353,400 / 475,000 / 950,000; also `task_started.model_context_window` **[F]** |
| Model id | `turn_context.model` (gpt-5.3-codex 3,328; gpt-5.4 865; ...); `effort` high/medium/low/xhigh/max **[F]** |
| Reasoning | `reasoning_output_tokens`; content only `encrypted_content` + `summary` + optional `content` **[F]** |
| Compaction | `compacted` (56; `replacement_history[]`, `window_number`, `window_id`, `latest_token_usage_record`), `response_item:compaction` (1), item `ContextCompaction` (55) **[F]** |
| `rate_limits` | on every token_count; constant noise **[F]** |

### §6 Timing
Record `timestamp` ISO-8601 UTC ms on all 126,016 **[F]**. Turn: `task_started.started_at` (1,740), `task_complete.completed_at`, `duration_ms` (1,353; p50 27.5 s, max 8,733 s), `time_to_first_token_ms` (1,288); older versions lack them **[F]**. Items: `started_at_ms`/`completed_at_ms` epoch ms (started only on 4,940); `CommandExecution.duration`, `McpToolCall.duration` = `{secs, nanos}` **[F]**. `exec_command` output text `Wall time: <n> seconds` (14,192) **[F]**. `turn_aborted.duration_ms` (220) **[F]**.
### §7 Tool calls
Linkage: `function_call` / `custom_tool_call` -> `*_output` by `call_id`; `item_completed` repeats executed items with richer fields **[F]**.

Names, count **[F]**: function_call `exec_command` 13,155; custom_tool_call `exec` (JS code mode) 2,137 and `apply_patch` 1,850; `write_stdin` 771; `update_plan` 699; MCP ~1,100 Rosetta + 80 KnowledgeBase, as `mcp__<Server>__<tool>` or `<tool>` with namespace `mcp__<Server>__` / `mcp__<Server>`; `spawn_agent` 243 and `wait_agent` 267 (namespace null, `multi_agent_v1` or `collaboration`); `wait` 80, `followup_task` 42, `send_message` 41, `list_agents` 33, `interrupt_agent` 6, `close_agent` 68, `send_input` 13; chrome-devtools tools, `view_image`, `request_user_input`, MCP resources, goals, `js`; response_item `web_search_call` 440 (`action.type` search / open_page / find_in_page).
MCP name forms vary (trailing underscores too); normalize both **[F]**.

| Purpose | Tool -> key **[F]** |
|---|---|
| Shell | `exec_command` -> `cmd` (+`workdir`, `yield_time_ms`, `max_output_tokens`); `write_stdin` -> `session_id`, `chars` |
| Code mode | `exec` `input` = raw JS text (not JSON) |
| File write | `apply_patch` `input` = raw patch text (`*** Begin Patch` **[A]**); item `FileChange.changes` = path -> `{type: update/add/delete, unified_diff / content, move_path}` |
| File read | no read tool; item `CommandExecution.parsed_cmd[]`: `read{cmd,name,path}` 1,275, `search` 321, `list_files` 199, `unknown` 1,381 (only 2,866 CommandExecution items, ~22% of exec_command calls); `view_image` -> `path` |
| Web | `web_search_call.action`; item `WebSearch`; `Extension kind=web.search`; chrome `navigate_page` -> `url` |
| Subagents | `spawn_agent` -> `message`, `agent_type`, `fork_context` or `fork_turns`, `model`, `reasoning_effort`; `send_message`/`followup_task` -> `target`, `message`; `wait_agent` -> `targets`, `timeout_ms` |
| MCP | item `McpToolCall{server, tool, arguments, status, duration, result|error}` |
| Plan | `update_plan` -> `plan`, `explanation` |

Failure **[F]**: `exec_command` output `Process exited with code N` (13,045; nonzero 919) or `Process running with session ID` (814); `CommandExecution.exit_code` and `status` (completed 2,601 / failed 265); `exec` output `Script completed` / `Script failed` (21) / `Script running`; `FileChange.status` failed 1; `McpToolCall.status`/`error`.
### §8 Skills, rules, instructions
- `session_meta.base_instructions.text`: one per file, p50 2,364 words **[F]**.
- Developer messages with leading tags: `skills_instructions` 337, `plugins_instructions` 125, `apps_instructions` 161, `permissions` 508, `collaboration_mode` 342, `multi_agent_role` 42; Rosetta bootstrap tags 5 each **[F]**.
- AGENTS.md: `world_state.state.agents_md` (178; `{directory,text}` 58, empty 120) **[F]**. `world_state` (`full` true = snapshot, false = delta) state keys: environments, skills, host_skills, permissions, tools, model, ... **[F]**.
- Skill content: user message with leading `<skill>` tag (22); SKILL.md read via `exec_command` (no skill tool) **[F]**; detect via `cmd` / `parsed_cmd[].path` **[A]**.
### §9 Hooks
No hook event records **[F]**. `item_completed HookPrompt{fragments[{text, hookRunId}]}` 1 item, with a user message tagged `<hook_prompt>` **[F]**. Hook `additionalContext` arrives as untagged developer/user messages **[A]**. Hook runs are effectively not recorded (0.98 to 0.174) **[F]**.
### §10 Large fields
| Field | n | p50 | p90 | max | >100w | bytes |
|---|---|---|---|---|---|---|
| function_call_output.output | 16,756 | 125 | 1,328 | 9,621 | 52% | 82.2 MB |
| item.aggregated_output | 2,744 | 137 | 1,257 | 103,803 | 55% | 26.0 MB |
| custom_tool_call_output.output[].text | 4,524 | 7 | 1,870 | 6,694 | 29% | 20.6 MB |
| message.content[].text | 19,591 | 32 | 250 | 4,706 | 19% | 18.1 MB |
| MCP result text | 380 | 343 | 4,992 | 13,617 | 60% | 4.8 MB |
| base_instructions.text | 472 | 2,364 | 3,314 | 4,227 | 100% | 7.7 MB |

Also: `item.stdout` / `formatted_output` (19.1 / 6.8 MB, duplicates), `custom_tool_call.input` (p90 503), `compacted.replacement_history[]` text **[F]**.
Byte share of 615,269,547 bytes: custom_tool_call_output 44%, function_call_output 105 MB, item_completed 93 MB, reasoning 34 MB, compacted 22 MB **[F]**. Bulk also sits in `compacted.replacement_history` (22 MB for 56 records) **[F]**.
### §11 Noise
`custom_tool_call_output.output[].image_url` base64 data URLs: 249 MB in 259 items = 40% of all bytes; more data URLs in `function_call_output` (16.6 MB), `compacted.guardian_history` (16.2 MB), messages, items **[F]**. `reasoning.encrypted_content` 30.7 MB **[F]**. Repeated per turn: `base_instructions`, `turn_context...developer_instructions` (4.7 MB), `thread_settings_applied`, `world_state` bodies, `token_count.rate_limits`, `internal_chat_message_metadata_passthrough` **[F]**. `item_completed` outputs duplicate each other and the call output **[F]**.
### §12 Errors and anomalies
- 0 malformed or truncated lines **[F]**.
- 2,798 task_started vs 2,377 task_complete + 360 turn_aborted **[F]**.
- 10 `function_call_output` without `call_id`; 5 outputs without call; 2 calls without output **[F]**.
- Drift **[F]**: `token_usage_record` only >= 0.153.0; `ordinal` absent in 3 files and missing on 28 messages and some meta records (session_meta, task_started); `turn_context.turn_id` absent in 584; `session_id` absent in 4 session_meta; `user_message` event only 4.
- Unknown shapes: `retained_context:verified_answer`, `compaction` response item, `Extension` items, guardian threads **[F]**.
- 4,408 duplicate `token_count`; DB 616 thread rows vs 437 file thread ids; `aggregated_output` max 103,803 words **[F]**.
### §13 Sample shapes
**[F]** In sample sessions the thread ids of a root and its children share leading hex digits (ids time-ordered **[A]**). Small single: 28 lines, 0.1 MB. Medium multi: root 300-430 lines + child 76-164 lines, 0.8-1.7 MB. Large multi with continuation and guardian child: 3 files in 3 day folders (root; continuation file of the same thread id with the `_<id>` name shape in the next day's folder; guardian child about 4 weeks later), 67.8 MB. Largest: 6 files (root in 2 files + 4 fork children, one child 66.6 MB), 3,857 lines, 145.0 MB. Most threads: 38 files in one day folder (21 `explorer`, 11 `worker` in `agent_role`), 14.0 MB.

## copilot

Scan **[F]**: every file, macOS, 2026-12-07.
### §0 Surfaces
| # | Store | Path | Files | Written by **[F]** |
|---|---|---|---|---|
| S1 | session-state events | `~/.copilot/session-state/<session-id>/events.jsonl` | 8 events files in 12 dirs, 2.3 MB | `workspace.yaml` `client_name`: `github/cli` 1, `vscode` 2, `vscode-agent-host` 2, `copilot-intellij` 3; producer `copilot-agent` in all |
| S2 | CLI index | `~/.copilot/session-store.db` | 1 | CLI |
| S3 | JetBrains | `~/.copilot/jb/<conversation-id>/partition-N.jsonl` | 60 files / 59 dirs | JetBrains plugin |
| S4 | VS Code chat sessions | `~/Library/Application Support/Code/User/workspaceStorage/<hash>/chatSessions/<session-id>.json` or `.jsonl` | 189 (29 json, 160 jsonl) in 15 workspaces | VS Code Copilot Chat (agent `github.copilot.editsAgent`) |
| S5 | VS Code transcripts | `workspaceStorage/<hash>/GitHub.copilot-chat/transcripts/<session-id>.jsonl` | 61 in 6 workspaces | VS Code Copilot Chat |
| S6 | VS Code global | `.../User/globalStorage/github.copilot-chat/session-store.db`, `agent-host.db`, `emptyWindowChatSessions/*.json(l)` (9) | | VS Code |
| S7 | Logs | `~/.copilot/logs/process-*.log` | 5 | runtime diagnostics, not session data |

Other stores seen, not profiled **[F]**: `chatEditingSessions/<session-id>/{state.json,contents/}`, `GitHub.copilot-chat/debug-logs/<session-id>/`, `chat-session-resources/<session-id>/call_*__vscode-*/content.txt` (spilled tool outputs; dir names of form `call_*__vscode-*`), `state.vscdb`.
Overlaps **[F]**: S5 ids are a subset of S4 ids (61/61). S1, S3, S4 ids do not overlap. 2 ids exist as both `.json` and `.jsonl` in S4.
### S1 §1 Locations and layout
- **[F]** One dir per session id: `~/.copilot/session-state/<session-id>/` with `events.jsonl` (8 of 12 dirs; others have only `workspace.yaml`, `checkpoints/`, `files/`, `research/`), `workspace.yaml` (12), `checkpoints/index.md`, `session.db` (5; empty tables), `vscode.metadata.json`, `rewind-snapshots/`, lock files.
- **[F]** `workspace.yaml` keys: `id, cwd, git_root, repository, host_type, branch, name, client_name, user_named, summary_count, created_at, updated_at`. `name` can be multi-line (use a YAML parser).
- **[F]** Workspace: `workspace.yaml.cwd`, `session.start.data.context.{cwd,gitRoot,repository,branch,headCommit,baseCommit}`.
- **[F]** Subagents inline in the same file (S1 §7). No partitions; append-only; `session.resume` events (3 in 2 files).
- **[F]** `docs/hooks/copilot.md` states `transcript_path = ~/.copilot/session-state/<id>/events.jsonl`. **[U]** Windows/Linux paths; `~/.copilot` is the usual home-relative root **[A]**.
### S1 §2 Record taxonomy
Discriminator `type`. Every record: `type, data, id, timestamp, parentId` (+ top-level `agentId` inside a subagent) **[F]**.

| type | n | files | data keys |
|---|---|---|---|
| tool.execution_start | 66 | 5 | toolCallId, toolName, arguments, turnId, model, parentToolCallId, mcpServerName+mcpToolName, shellToolInfo (`hasWriteFileRedirection, possiblePaths`) |
| tool.execution_complete | 66 | 5 | toolCallId, model, interactionId, turnId, success, result (`content, detailedContent`, `structuredContent`), toolTelemetry, error (8), parentToolCallId |
| hook.start / hook.end | 56 / 56 | 6 | hookInvocationId, hookType, input / success, output (16) |
| permission.requested / completed | 53 / 53 | 4 | requestId, permissionRequest (`kind` read 36, shell 12, mcp 5), toolCallId, result |
| assistant.message | 52 | 6 | messageId, model, content, toolRequests, interactionId, turnId, outputTokens (50), requestId, apiCallId, phase, reasoningText, reasoningOpaque, encryptedContent, parentToolCallId |
| assistant.turn_start / turn_end | 51 / 47 | 8 / 7 | turnId, interactionId / turnId |
| user.message | 17 | 8 | content, transformedContent, interactionId, parentAgentTaskId, attachments (all empty), agentMode, delivery |
| system.message | 16 | 8 | role, content (+contentBlocks, metadata) |
| session.start | 8 | 8 | sessionId, version, producer, copilotVersion, startTime, selectedModel, contextTier, context, reasoningEffort |
| session.shutdown | 8 | 5 | shutdownType, totalPremiumRequests, totalNanoAiu, totalApiDurationMs, sessionStartTime, codeChanges, modelMetrics, currentTokens, systemTokens, conversationTokens, toolDefinitionsTokens, tokenDetails, currentModel |
| subagent.started / completed | 3 / 3 | 3 | toolCallId, agentName, agentDisplayName, (model) |
| others | | | subagent.deselected 6, abort 5 (`user_initiated`), session.auto_mode_resolved 3, session.resume 3, session.usage_record 2, session.usage_checkpoint 2, session.model_change 1, session.compaction_start/complete 1/1 |

Nested **[F]**: `toolRequests[]` `name, toolCallId, type, arguments` (+`intentionSummary`, or MCP keys). Arguments: `view{path,view_range}`, `glob{pattern,paths}`, `bash{command,description,initial_wait,mode}`, `sql{query,description}`, `rg{pattern,paths,glob,...}`, `task{agent_type,name,description,prompt,mode}`, `skill{skill}`, `lsp{...}`, `report_intent{intent}`.
### S1 §3 Entry identity
**[F]** `id` (UUID) on every record; `parentId` forms a chain (169/169 in one file: null or a previously seen id). Domain ids: `toolCallId`, `turnId`, `interactionId`, `messageId`, `hookInvocationId`, `requestId`, `apiCallId`.
### S1 §4 Turns
**[F]** `assistant.turn_start`/`turn_end` bracket one model step by `turnId` (51 starts, 47 ends: aborted turns lack an end). `interactionId` groups all turns of one user message. `user.message` is the request boundary.
### S1 §5 Model calls and context
- **[F]** Per call: `assistant.message.outputTokens` (50 of 52) and `model`; no input tokens on assistant.message.
- **[F]** `session.usage_record.usage` (41 keys: `inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens, cost, duration, maxPromptTokens, ...`) only 2 records in 1 file; do not rely on it.
- **[F]** `session.shutdown` (8 events, 5 files): `tokenDetails.{input,cache_read,cache_write,output}.tokenCount`, `modelMetrics.<model>.{requests.count, usage.{inputTokens,outputTokens,cacheReadTokens,cacheWriteTokens,reasoningTokens}}`, `currentTokens, systemTokens, conversationTokens, toolDefinitionsTokens`, `totalApiDurationMs`, `totalPremiumRequests`, `totalNanoAiu`, `codeChanges`. The reliable context snapshot; 3 of 8 files have none.
- **[F]** `session.compaction_complete` gives pre/post tokens. Context window size not seen (`maxPromptTokens` only in usage_record) **[U elsewhere]**. `selectedModel` values such as `auto`, `gpt-5.4`.
### S1 §6 Timing
**[F]** `timestamp` ISO-8601 Z on every record; `session.start.startTime`, `session.shutdown.sessionStartTime` (epoch ms), `totalApiDurationMs`. Per-tool duration from start/complete timestamps **[A]**.
### S1 §7 Tool calls
- **[F]** Link: `tool.execution_start.toolCallId` = `tool.execution_complete.toolCallId` = `assistant.message.toolRequests[].toolCallId` (= `permission.completed.toolCallId`). Error: `success:false` (8 of 66) + `data.error`.
- **[F]** Names: bash 16, view 16, glob 11, sql 6, rg 4, task 3, report_intent 2, lsp 2, skill 1; MCP `rosetta-<tool>` 5.
- **[F]** Paths: `arguments.path`/`paths[]`; bash `shellToolInfo.possiblePaths` + `hasWriteFileRedirection` (Copilot-supplied hint), `arguments.command`.
- **[F]** Subagents: `task` call, then `subagent.started{toolCallId,agentName,agentDisplayName}` ... `subagent.completed`; inner events carry top-level `agentId` and `data.parentToolCallId`; same file.
- **[F]** MCP: `mcpServerName`, `mcpToolName` on start and on `toolRequests`.
### S1 §8 Skills, rules, instructions
**[F]** `system.message.content` (16, p50 4,367 words) = assembled system prompt, including instruction files **[A: content not inspected]**. Skill = tool `skill{skill}`. Custom agents = `task.arguments.agent_type`. `transformedContent` differs from `content` (after hook/instruction expansion) **[A]**.
### S1 §9 Hooks
**[F]** `hook.start`/`hook.end` paired by `hookInvocationId`; `hookType` postToolUse 13, preToolUse 11, agentStop 10, userPromptSubmitted 6, sessionEnd 6, sessionStart 5, userPromptTransformed 3, subagentStop 1, preCompact 1. `input` keys match `docs/hooks/copilot.md`; `output` in 16 of 56 hook.end; `success` flag.
### S1 §10 Large fields
Words, p50 / p90 / max **[F]**: `system.message.content` (16) 4,367 / 5,836 / 5,836; `compaction_complete.summaryContent` (1) 720; `result.structuredContent.result` (4) 1,782 / 4,741; `result.detailedContent` / `content` (58) 19 / 522 / 2,061 and 13 / 116 / 2,266; `assistant.message.content` (52) 6 / 64 / 189; `reasoningText` (10) 60 / 170; `user.message.content` / `transformedContent` (17) 43 / 154 and 51 / 178.
### S1 §11 Noise
`system.message` content, `reasoningOpaque`, `encryptedContent`, `result.content` vs `detailedContent` (duplicates), `toolTelemetry.restrictedProperties`, `permission.requested.promptRequest`, `auto_mode_resolved` model lists, `hook.start.input.toolResult/toolArgs` (duplicate tool events), `usage_checkpoint` caches **[F]**.
### S1 §12 Errors and anomalies
**[F]** 8 tool errors; 5 `abort`; turn_start 51 vs turn_end 47; 3 of 8 files without `session.shutdown`. One dir used by 4 clients; `copilotVersion` `unknown` in 5 of 8; `version` 1 in all. 4 of 12 dirs have no `events.jsonl`; 1 S2 id has no dir. Lines are long (329 KB in 132 lines).
### S1 §13 Samples
**[F]** Sizes 43 KB / 8 lines (smallest) to 407 KB / 169 lines (largest, shutdown with tokens). The 329 KB / 132-line file has a subagent, a compaction and hooks.
### S1-adjacent stores (S2, S3)
S2 `session-store.db` **[F]**: tables `sessions` (11), `turns` (14; user/assistant text per turn), `assistant_usage_events` (3; per-call tokens with `agent_id`, `parent_tool_call_id`, `initiator` user / sub-agent / agent); no tool calls; partial coverage. Enrichment only.

S3 JetBrains **[F]**: `partition-N.jsonl`; dir name = `conversationId`; compaction opens a new partition whose first record is `partition.created{source:"compression", summary}`. Types `tool.execution_start/complete`, `assistant.message` (`iterationNumber`, `thinking`), `user.message`, `user.message_rendered`, `assistant.turn_start/turn_end` (`turnStatus`), `partition.created`. `parentId` null on all records; no cwd, model, tokens or hooks; `run_subagent` is one opaque call.
### S4 §1 Locations and layout
- **[F]** `~/Library/Application Support/Code/User/workspaceStorage/<hash>/chatSessions/<session-id>.json` (29) or `.jsonl` (160); file stem = `sessionId` (189/189). Same id in both forms: 2 (dedupe; which to prefer **[A]**). Folderless windows: `globalStorage/emptyWindowChatSessions/`.
- **[F]** Workspace: `<hash>/workspace.json` = `{"folder": "file://..."}` (18/18). Multi-root `workspace` key **[U]**.
- **[F]** Subagents inline (S4 §7). One session = one file.
- Windows `%APPDATA%\Code\User\workspaceStorage`, Linux `~/.config/Code/User/workspaceStorage` **[A, not verified]**; Insiders/forks use other dirs **[A]**.
### S4 §2 Record taxonomy
`.json` **[F]**: one object, `version` 3: `version, creationDate (epoch ms), sessionId, responderUsername, initialLocation, requests[], hasPendingEdits, inputState, lastMessageDate, customTitle?, responderAvatarIconUri`; 2 files hold only draft state.

`.jsonl` **[F]**: each line `{kind, k?, i?, v}`. Rebuild rule verified with 0 errors over 160 files (same key set as `.json`):

| kind | meaning | count | rule |
|---|---|---|---|
| 0 | snapshot, always line 1 | 160 | `state = v` (full session object, plus `pendingRequests`) |
| 1 | set | 661 | `k` = path of keys/indices; `state[k...] = v` |
| 2 | push/splice | 263 | at path `k`: if `i` present truncate to `i`; then extend with `v` |

Path heads: `requests` (set 399, push 263), `inputState` 167, `customTitle` 46, `responderUsername` 31, `hasPendingEdits` 18. 55 of 160 jsonl and 11 of 29 json have zero requests **[F]**.

Request (246) **[F]**: `requestId`, `timestamp` (epoch ms), `message{text, parts[]}`, `agent{...14 keys}`, `modelId`, `responseId`, `variableData{variables[]}`, `response[]`, `result` (241), `followups`, `modelState{value, completedAt}`, `timeSpentWaiting`, `modeInfo{...}` (164), `elapsedMs` (100), `completionTokens` (99), `promptTokens` (23), `copilotCredits` (23), `isCanceled` (18), `editedFileEvents`, `hiddenFromTranscript`, `isSystemInitiated`.
`response[]` part `kind`: toolInvocationSerialized 1216, thinking 876, no kind (markdown `value`) 860, inlineReference 264, prepareToolInvocation 256, mcpServersStarting 228, textEditGroup 82, undoStop 36, codeblockUri 36, hook 27, others <=6 **[F]**.
### S4 §3 Entry identity
**[F]** `requestId`, `responseId`, `result.metadata.modelMessageId`, `toolCallId` per tool part, `thinking.id`, `sessionId`. Other parts have no id: address by (request index, part index).
### S4 §4 Turns
**[F]** One `requests[]` element = one user prompt + the whole agent response. `result.metadata.toolCallRounds[]` = model iterations (`response, toolCalls[], thinking`). Cancelled: `isCanceled` (18); errors: `result.errorDetails{message, responseIsIncomplete, code}` (25).
### S4 §5 Model calls and context
- **[F]** `modelId` (`copilot/claude-sonnet-4.6` 124, `claude-sonnet-4.5` 60, `gpt-5.4` 36, ...; `auto` 2) and `result.metadata.resolvedModel` (148, actual model when `auto`).
- **[F]** Tokens on a subset: `result.metadata.{promptTokens, outputTokens}` 162 of 246; `request.completionTokens` 99; `promptTokenDetails` 23; `result.usage` 13; `copilotCredits` 23. No context window, no cache read/write. 84 of 246 requests carry no token data.
### S4 §6 Timing
**[F]** `request.timestamp` (epoch ms, all), `result.timings.{totalElapsed, firstProgress}` ms (239 / 234), `elapsedMs`, `timeSpentWaiting`, `modelState.completedAt`, `creationDate`, `lastMessageDate`.
### S4 §7 Tool calls
- **[F]** Part `toolInvocationSerialized`: `toolId, toolCallId, invocationMessage, pastTenseMessage, isComplete, isConfirmed, source{type,label,...}, toolSpecificData, resultDetails, subAgentInvocationId, ...`. Request side: `result.metadata.toolCallRounds[].toolCalls[]{name, arguments (JSON string), id}` and `toolCallResults{<callId>: ...}` (145 requests; huge trees).
- **[F]** Error: `resultDetails.isError` (81 parts with resultDetails, MCP/input-output only); built-in tools expose no error flag. `isConfirmed` on 1212 of 1216, absent on 4 (denied/pending).
- **[F]** `toolId`: copilot_readFile 506, run_in_terminal 195, manage_todo_list 112, copilot_findTextInFiles 98, copilot_findFiles 56, mcp_knowledgebase_get_document 52, copilot_createFile 47, copilot_listDirectory 26, copilot_replaceString 18, runSubagent 17, mcp_rosetta_* 26, copilot_memory 11, copilot_applyPatch 10, vscode_askQuestions 5, copilot_multiReplaceString 5, get_terminal_output 5, others.
- **[F]** `toolSpecificData.kind`: terminal 194 (`commandLine.{original,forDisplay,toolEdited}, cwd, isBackground, terminalCommandOutput.text`), todoList 112, input 80 (MCP `rawInput`), subagent 17 (`prompt`, `result`, agent name).
- **[F]** Paths: `toolCallRounds[].toolCalls[].arguments`, `inlineReference`, `textEditGroup.uri`, `contentReferences`, `variableData.variables[]`. URLs: fetchWebPage args **[A]**.
- **[F]** Subagents inline: parent part `toolSpecificData.kind:"subagent"` (runSubagent / explore_subagent); child parts carry `subAgentInvocationId` = parent `toolCallId` (207/207 resolve in the same request).
- **[F]** MCP: `source.type:"mcp"` (80; `serverLabel`), toolId `mcp_<server>_<tool>`; built-in `source.type:"internal"` (1136).
### S4 §8 Skills, rules, instructions
**[F]** `variableData.variables[]` (494): `kind` promptFile 413, promptText 68, file 13; `id` prefix `instructions` 407 (custom instruction files **[A by id]**); `automaticallyAdded` 481. `message.parts[].kind:"prompt"` = prompt-file/slash invocation (18). `modeInfo.modeId/modeName/modeInstructions`. MCP server instructions `source.instructions` (79). Skills: no distinct record **[U]**.
### S4 §9 Hooks
**[F]** Part `kind:"hook"` (27): `hookType` PostToolUse 14, SessionStart 10, Stop 2, PreToolUse 1; keys `systemMessage`, `stopReason`. `disabledClaudeHooks` (1).
### S4 §10 Large fields
Words, n and p50 / p90 / max **[F]**: `resultDetails.output[].value` (157) 717 / 2,498 / 15,398; `result.metadata.renderedUserMessage[].text` (211) 160 / 665 / 7,659; `toolCallResults.<id>...` per node up to 12,988; `variableData.variables[].value` (68) 1,325 / 1,325 / 1,835; `terminalCommandOutput.text` (105) 4 / 2,133 / 4,471; subagent `result` (16) 233 / 599 / 1,878 and `prompt` (17) 83 / 330 / 540; `toolCallRounds[].toolCalls[].arguments` (958) 6 / 38 / 8,217; `message.text` prompt (246) 6 / 30 / 262.
File sizes **[F]**: json p50 57 KB, max 3.09 MB; jsonl p50 29 KB, max 1.09 MB.
### S4 §11 Noise
`toolCallResults`, `renderedUserMessage`, `renderedGlobalContext`, `cacheKey`, repeated `agent{...}`, `modelState`, `followups`, `responseMarkdownInfo`, empty `contentReferences`/`codeCitations`, `inputState` (UI draft), `undoStop`, `mcpServersStarting`, `prepareToolInvocation` (duplicate of tool part), duplicate command lines **[F]**.
### S4 §12 Errors and anomalies
**[F]** 25 `errorDetails`; 18 canceled; 4 tools without `isConfirmed`; `version` 3 in all; 2 ids in both forms; 11 json and 55 jsonl without requests; `modelState.value` enum {0,1,2,4} meaning **[U]**; draft-only json have a different key set.
### S4 §13 Samples
**[F]** jsonl: small 28 KB / 1 line / 1 request; median 74 KB; p90 628 KB / 12 lines / 6 requests; largest 1.09 MB / 21 requests. json: small 46 KB; median 350 KB; p90 1.78 MB (has a `.jsonl` twin); largest 3.09 MB / 15 requests.
### S4 Open questions
- **[U]** Windows and Linux paths of all stores; Insiders and other VS Code forks; JetBrains stores of other IDEs.
- **[U]** Meaning of `modelState.value`; kind-2 index semantics beyond "truncate to `i`" (verified only by zero errors and matching shape, not against a `.json` twin).
- **[U]** Whether S4 `.json` files are legacy (dates suggest Jan-Feb 2026 **[A, mtime only]**).
- **[U]** Content of `system.message` and `renderedMessage` (not inspected).
- **[U]** Skills in S4 and S3; S5 subagent linkage and `parentId` chain on all files.
- Not covered: `chatEditingSessions`, `chat-session-resources` content, state.vscdb values, agent-host.db payload, logs content, `rewind-snapshots`.
### S5, S6, S7 (out of scope)
S5 VS Code transcripts **[F]**: same record family as S1 (`session.start`, `user.message`, `assistant.turn_start/turn_end`, `assistant.message`, `tool.execution_start/complete`); stem = `sessionId`, every id also in S4; the `transcript_path` passed to VS Code hooks. No model, tokens, durations or tool results; subagent inner events not recorded; tool names differ from S4 (`read_file` vs `copilot_readFile`).
S6 **[F]**: `agent-host.db` SQLite index of VS Code agent-host sessions (185); payload format **[U]**. S7 **[F]**: runtime diagnostic text logs, no prompts.
### §14 Recommendation
| Store | Cover? | Find a session id | Limits |
|---|---|---|---|
| S1 events.jsonl | YES, primary: turns, tools + results, inline subagents, hooks, shutdown tokens, compaction | `~/.copilot/session-state/<session-id>`; `workspace.yaml`; hook payload `sessionId`/`transcriptPath` | 8 of 12 dirs have events; tokens only at `session.shutdown` (may be missing); `client_name` mixes clients |
| S4 chatSessions | YES, second primary: VS Code Copilot Chat sessions | file stem = `sessionId`; scan every `workspaceStorage/*/chatSessions/`; `workspace.json` maps hash to folder | two forms (`.jsonl` needs the rebuild rule); 2 id twins; partial tokens (162/246); huge result trees; no per-call event stream |
| S5 transcripts | OPTIONAL fallback | same id as S4 | no model, tokens, results or timings; 61 of 189 sessions |
| S3 JetBrains | YES if JetBrains is in scope | dir name = conversationId | no model/tokens/workspace; `parentId` null; partitions in order |
| S2 session-store.db | NO; optional index | `sessions.id` | 11 sessions, turn texts, 3 usage rows |
| S6, S7 | NO | | |

Resolution order for `copilot <session-id>`: (1) `~/.copilot/session-state/<session-id>/events.jsonl`; (2) `workspaceStorage/*/chatSessions/<session-id>.jsonl|.json`, S5 transcript only when S4 is missing; (3) `~/.copilot/jb/<session-id>/partition-*.jsonl`. Ids do not overlap across (1)-(3) on this machine **[F]**. Sniff by first line: `type:"session.start"` + `producer` vs `{"kind":0,...}` vs `partition.created`/`user.message`.

## cursor

Scan **[F]**: 836 `.jsonl` files (337 parent + 499 subagent), 24,443 records, 0 unparseable lines, 0 empty files; macOS, Cursor 3.x.
### §1 Locations and layout
| Item | Finding |
|---|---|
| Parent file | `~/.cursor/projects/<enc>/agent-transcripts/<session-id>/<session-id>.jsonl` (337 files, 16.5 MB) **[F]** |
| Subagent file | `.../agent-transcripts/<session-id>/subagents/<agent-id>.jsonl` (499 files, 24.8 MB; 65 parents). Separate files **[F]** |
| Id | UUID. Parent id = hook `session_id` = `conversation_id` (docs/hooks/cursor.md) = SQLite `composerId` **[F]** |
| Parent to subagent | Only by folder nesting; no parent key in the subagent file. 291 of 499 subagent ids appear in parent text (assistant text, `Task`, `CallDynamicTool`, `Subagent` inputs) **[F]**. SQLite `composerHeaders.isSubagent=1` (498 rows) and `composerData.subagentComposerIds` give a link **[U in detail]** |
| `<enc>` | absolute workspace path, leading `/` dropped, `/` replaced by `-`. Handling of `.`, `_` **[U]**; lossy (`-` in names) **[F]**. Also temp-dir and `empty-window` dirs; 19 of 211 project dirs hold `agent-transcripts` **[F]** |
| Siblings | `canvases`, `mcps`, `terminals`, `agent-tools`, `assets`, `uploads`, `rules` (not profiled) |
| OS paths | macOS verified; Linux/Windows **[U]** |
| Hook `transcript_path` | real value `.../agent-transcripts/<id>/<id>.jsonl` (hook logs); `null` on sessionStart/beforeSubmitPrompt until the file exists. docs/hooks/cursor.md writes it without the `<id>/` folder; logs contradict it. Subagent `agent_transcript_path` observed `null` **[F]** |
| Other stores | no `~/.cursor/chats`; `~/.cursor/ai-tracking/ai-code-tracking.db`; `~/.cursor/snapshots/` (bare git repos); `~/.cursor/plans/*.plan.md`; global `state.vscdb` (3.2 GB); `conversation-search.db` **[F]** |

### §2 Record taxonomy
Discriminator: `role`, else `type` **[F]**.

| Kind | Records | Files | Keys |
|---|---|---|---|
| `role=user` | 2,954 | 832 | `message`, `role` |
| `role=assistant` | 19,921 | 826 | `message`, `role` |
| `type=turn_ended` | 1,568 | 548 | `status`, `type` (1,299); + `error` (269) |

`message` has only `content`, always a list. Parts: user `text` (1 per record); assistant `text` 16,228, `tool_use` 28,916 (`type, name, input`, no `id`). Absent: tool_result, thinking, image parts, `id`, `model`, `usage`, `timestamp` **[F]**.
`turn_ended.status`: success 1,293, error 252, aborted 23. `error` kinds: user aborted 163 + 17, monthly usage limit 53, `composer_abort_controller_aborted` 14, `new_message_submitted` 11, resource exhausted 3, usage limit 4, others <=2. 547 last in file, 1,021 mid-file (a turn boundary); 4 files begin with one; 422 in subagent files **[F]**.
### §3 Entry identity
**[F]** No per-record id: line number only. Session id = file UUID; subagent id = subagent file UUID. Tool calls have no id. SQLite `bubbleId:<composerId>:<bubbleId>` rows have `bubbleId`, `requestId`, `toolFormerData.toolCallId/modelCallId`; no join key from the JSONL (mapping by order **[U]**).
### §4 Turns
**[F]** User record = prompt boundary; no tool results in the file. Transitions: assistant→assistant 17,135; user→assistant 2,786; assistant→user 1,963; user→user 159 (queued prompts). User text starts with `<timestamp>` 1,887, `<user_query>` 958, `<manually_attached_skills>` 46, `<attached_files>` 18, `<available_subagent_types>` 12, `<cursor_commands>` 12, others. `<user_query>` occurs in 2,851 of 2,954 user records: the real prompt is inside it; wrappers are context. Subagent files: first user record = delegated prompt. `turn_ended` ends an agent turn.
### §5 Model calls and context
| Datum | JSONL | Elsewhere |
|---|---|---|
| Model id | ABSENT | `composerData:<id>.modelConfig.modelName`; `selectedModels`; hooks `model`/`model_id` **[F]** |
| Tokens | ABSENT | bubble `tokenCount{inputTokens,outputTokens}` all 0 in 9,744 sampled; `composerData.usageData` empty **[F]** |
| Context % | ABSENT | `composerHeaders.value.contextUsagePercent` (321 of 327 matched; p50 24.0, max 94.3) **[F]** |
| Call count | assistant records approximate steps | `toolFormerData.modelCallId` |

### §6 Timing
**[F]** No timestamp keys. `<timestamp>` tag in user text (1,940 occurrences; 1,887 of 2,954 user records start with it): human-format weekday, date, `H:MM AM/PM (UTC-<n>)`, minute resolution, local offset. File mtime vs `composerHeaders.lastUpdatedAt`: p50 diff 18.9 s, range -169 s to 38,039 s. SQLite `composerHeaders.createdAt/lastUpdatedAt` (ms epoch), bubble `createdAt`, `startedAtMs`. Per-record timing impossible from JSONL.
### §7 Tool calls
**[F]** tool_use has no id and no result record; failure only as `turn_ended.error`. Results only in SQLite `toolFormerData.result/error/status/userDecision` (136 errors in 4,726 sampled calls).
Counts (28,916): Shell 9,295; Read 7,849; StrReplace 2,909; Grep 1,942; UpdateCurrentStep 1,471; ReadFile 1,126; CallDynamicTool 945; Write 943; Glob 784; CallMcpTool 326; TodoWrite 285; Task 260; rg 224; GetDynamicTools 195; AskQuestion 112; ApplyPatch 108; updateCurrentStep 34; ReadLints 32; AwaitShell 30; Subagent 10; WebFetch 9; others <=6 (incl. ask_question 4, call_mcp_tool 1, GetDynamicTool 1). Aliases differ in case/name.

| Purpose | Tool: input keys **[F]** |
|---|---|
| Read | Read / ReadFile: `path` (+`offset`, `limit`); ReadLints: `paths` |
| Write/edit | Write: `path`, `contents`; StrReplace: `path`, `old_string`, `new_string`/`new_str`; Delete: `path`; ApplyPatch: `input` string (patch text) |
| Search | Grep/rg: `path`, `pattern`, `glob`; Glob: `glob_pattern`, `target_directory`; SemanticSearch: `target_directories` |
| Shell | Shell: `command`, `description`, `working_directory`, `block_until_ms`; AwaitShell: `task_id`/`shell_id`, `pattern` |
| Web | WebFetch `url`; WebSearch `search_term` |
| MCP / dynamic | CallMcpTool: `server`, `toolName`, `arguments`; CallDynamicTool: `namespace`, `toolName`, `arguments` (+`mcpDetails`) |
| Subagent | Task: `subagent_type`, `description`, `prompt`, `model`, `run_in_background`, `resume`; Subagent: `subagent_type`, `prompt`, `readonly`, `resume` |
| Progress | UpdateCurrentStep: `current_step`, `completed_subtitle`, `final_summary`; TodoWrite: `todos`, `merge` |

### §8 Skills, rules, instructions
**[F]** No skill/rule record. 887 tool inputs mention `SKILL.md`; `<manually_attached_skills>` 46; `<agent_skills>` 4; `<cursor_commands>` 12. Rules: `.cursor/rules`/`.mdc` in 27 tool inputs; AGENTS.md in 59. Always-on rule content is NOT in the JSONL. Hook `beforeSubmitPrompt.attachments[]{type:"rule",file_path}` lists active rules; SQLite bubble has `cursorRules`, `cursorCommands`. Plugin content **[U]**.
### §9 Hooks
**[F]** No hook records or outputs in the JSONL. Hook runs only in hook logs; `composerData.stopHookLoopCount` in SQLite.
### §10 Large fields
Words, n and p50 / p90 / max / share >100 **[F]**: Write `input.contents` (936) 592 / 2,022 / 8,217 / 93.4%; user `text` (2,954) 28 / 384 / 6,576 / 28.3%; assistant `text` (16,228) 55 / 328 / 6,121 / 33.5%; Shell `input.command` (9,294) 26 / 90 / 4,284 / 8.2%; ApplyPatch `input` (111) 140 / 1,170 / 3,937 / 64%; Task/Subagent `input.prompt` (271) 498 / 1,039 / 1,906 / 79.3%; `input.final_summary` (418) 39 / 86 / 608 / 7.9%. All other string fields max <50 words.
### §11 Noise
Write `contents`, StrReplace strings, ApplyPatch text (keep path + size); long assistant text; user wrapper tags (`<available_subagent_types>`, `<dynamic_tool_catalog>`, `<cursor_commands>`, `<git_status>`, `<attached_files>`, `<uploaded_documents>`; up to 6,576 words); Task prompts; Shell heredocs; UpdateCurrentStep and GetDynamicTools bookkeeping; TodoWrite `todos` **[F]**.
### §12 Errors and anomalies
**[F]** 269 `turn_ended.error` (57 usage-limit). 159 user→user records; 4 files start with `turn_ended`. Tool name aliases; `new_str` vs `new_string`; empty-input calls. Only 291 of 499 subagent ids referenced from the parent. 21 of 337 transcript ids and 1 of 499 subagent ids have no `composerHeaders` row. Hook doc path vs real path mismatch (§1). NULL keys in `cursorDiskKV` (2).
### §13 Sample shapes
**[F]** Parent lines p50/p90/max 15 / 94 / 476, bytes 14 KB / 110 KB / 1.0 MB; subagent lines 13 / 54 / 222, bytes 23 KB / 128 KB / 678 KB. Smallest parents: 1 line, under 0.3 KB.
### §14 Limits and best alternatives
| Not in JSONL | Best alternative |
|---|---|
| Tool results, outputs, errors per call | SQLite `cursorDiskKV` `bubbleId:<composerId>:<bubbleId>.toolFormerData` (result, error, status) |
| Per-record timestamps | `<timestamp>` tag (minute); bubble `createdAt`/`startedAtMs`; header `createdAt/lastUpdatedAt` |
| Model id | `composerData.modelConfig.modelName`; hooks `model` |
| Tokens | none usable; `contextUsagePercent` in `composerHeaders` |
| Title, status, subagent link | `composerHeaders` (name, isSubagent, subagentTypeName), `composerData.status`, `subagentComposerIds` |
| Thinking, rules content, hook runs | not recorded |

SQLite caveats **[F]**: 3.2 GB DB, WAL in use; read-only open worked; schema Cursor-internal, undocumented. **[U]** Linux/Windows paths, special-char encoding, Cursor CLI sessions, workspaceStorage `state.vscdb`, bubble-to-line mapping.

## Corrections (oracle-qa)

Rules from answer-key scripts that read the raw files of 8 keyed sessions (2 per agent; Copilot = 1 CLI + 1 VS Code). They win over the profiles. Numbers marked "keyed" come from one or two sessions only.

**Claude**
- Model call = distinct `message.id` per file; usage from the LAST record of the group; `<synthetic>` groups excluded from calls and tokens (keyed: 0 and 6 in the main files).
- Tokens: `input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`; total = sum of the four. Context per call = input + cache_read + cache_creation.
- Model: `message.model`. `meta.json` `model` is an alias such as `opus` and differs from `message.model`.
- Human prompt = `type=user`, not tool_result, not `isMeta`, `origin.kind=="human"`. Records with no `origin` and not meta are a fallback (keyed medium session: 2).
- Subagent "turn count" is not a recorded field; the key gives non-tool-result user records (first prompt + injected peer/task messages).
- Threads = main + `<session>/subagents/agent-*.jsonl`; parent = `meta.toolUseId` = `Agent` `tool_use.id` in main or another subagent file.
- Timestamps step backward in file order (keyed large main file: 98 backward steps); gaps use file order.
- Failed call = `tool_result.is_error: true`. Shell writes: authoritative `toolUseResult.bashEditDiff.changedFiles`; regex heuristics otherwise.
- Hooks: a hook event may appear as `hook_success` or as `async_hook_response`, varying by session. Keyed large session: `hook_success` only `SessionStart:startup` and `SessionStart:compact`; PostToolUse, SubagentStart, PostToolUseFailure (and SessionStart) as `async_hook_response`. Keyed medium session: PostToolUse as `hook_success`, no `async_hook_response`.
- Inter-agent messages: `SendMessage` tool_use calls; received as `origin.kind=peer` user records (`from`, `handback`).

**Codex**
- Thread = distinct `session_meta.id` of each file's first record. A continuation file has the SAME id as the root (`history_base`); ordinals present in both files are counted once. Their bytes may differ (keyed large session: 7 overlapping ordinals, 7 differing).
- Fork children copy the parent prefix. Own records = `ordinal >= subagent_history_start_ordinal` for children with `forked_from_id` (keyed: 9-11, pointing inside the file); non-fork (guardian) children are all own. The profile's boundary for files where the value equals the line count stays **[U]** (§1).
- Model call = unique `token_usage_record.response_id`; else `token_count` with non-null info whose `total_token_usage` differs from the previous event. Per-call sums equal the last cumulative `thread_token_usage`/`total_token_usage` for every keyed thread.
- Tokens: input includes cached; cached is a subset; output includes reasoning; reasoning is a subset; total = input + output. Context per call = `usage.input_tokens`.
- User prompts = `item_completed UserMessage` (fork children have none: the task arrives as an inter-agent message). Turn = `task_started` ... `task_complete`|`turn_aborted` with the same `turn_id`; a UserMessage can arrive after `task_started`.
- Tool calls = `function_call` + `custom_tool_call` by name; non-MCP namespaces such as `collaboration` dropped, `mcp__Server__tool` kept. Work inside code-mode `exec` appears only as `item_completed` items (CommandExecution, FileChange, ImageView, McpToolCall, Extension): two layers, call and item.
- Failed = `Script failed`, nonzero `Process exited with code`, CommandExecution failed / `exit_code != 0`, FileChange failed, McpToolCall not completed; one failing operation can yield both an output record and an item record. `Extension` items count as non-failed results.
- Files written = `FileChange.changes`; reads = `parsed_cmd` type `read`; skills = reads of `SKILL.md`; hooks not recorded.

**Copilot CLI**
- Call = `assistant.message` (distinct `messageId`). Subagent agent key = its `task` `toolCallId` = top-level `agentId` on inner events.
- Tokens: per agent only `outputTokens`; input/cache only at `session.shutdown`, one per run segment, each covering its own segment, not cumulative (keyed: 3 segments, separated by `session.resume`).
- `tokenDetails.input` is uncached input; `modelMetrics.*.usage.inputTokens` includes cache.
- Hook context = `hook.end` with `output.additionalContext`.

**VS Code Copilot**
- Replay: kind 0 snapshot, 1 set at path `k`, 2 push (truncate to `i` if present, then extend). Request = prompt + whole response.
- Tokens only per request (`result.metadata.promptTokens/outputTokens`). Wall = `result.timings.totalElapsed`. Model calls = `toolCallRounds` length.
- `result.details` holds a per-request model label (display name and multiplier, shape `<model> • <n>x`); `resolvedModel` absent in the keyed session.
- Tool output = `toolInvocationSerialized.resultDetails.output` (list of `{value}`), only on invocations that carry resultDetails. Markdown parts may have no `kind`: count `kind` markdownContent or no kind with a non-empty string `value`.

**Cursor (JSONL only)**
- Human prompt = user record containing `<user_query>`.
- Tool aliases merged: ReadFile→Read, updateCurrentStep→UpdateCurrentStep, ask_question→AskQuestion, rg→Grep, call_mcp_tool→CallMcpTool, GetDynamicTool→GetDynamicTools.
- Time only from `<timestamp>` tags (minute resolution, local offset). Tokens, models, calls, results, per-call failures, hooks, rules, compaction: not recorded.
- Spawn mapping (call to subagent file) not recorded. Subagents can be spawned through `CallDynamicTool` (namespace `cursor`, toolName `Task`; keyed: 31 calls for 12 subagent files).
- Interventions: `turn_ended` with status aborted or error starting `User aborted`.

## Product coverage (local check, macOS, 2026-12-24)

| Product | Read by `transcript` | Evidence **[F]** unless marked |
|---|---|---|
| Claude Code CLI | yes, `claude` | sections above |
| Claude Cowork (Claude desktop app, local sessions) | yes, `claude` | `<app support>/Claude/local-agent-mode-sessions/<id>/<id>/<session>/.claude/projects/<dir>/<id>.jsonl` holds the same records; one session counted against an independent count. The `audit.jsonl` beside it is another file and is not the transcript. Cowork sessions that run only in the cloud leave no local file to check **[U]** |
| Codex CLI | yes, `codex` | sections above; `session_meta.originator` `codex-tui`, `codex_exec`, `codex_cli_rs` |
| Codex desktop app and its work mode | yes, `codex` | same store and record types; `originator` `Codex Desktop`, `codex_work_desktop` |
| Copilot CLI, Copilot in VS Code | yes, `copilot` | sections above. JetBrains `jb` partitions and VS Code `transcripts` files are refused (FR-TRNS-0002) |
| Cursor | yes, `cursor` | sections above |
| Gemini CLI | no | one local file, `~/.gemini/tmp/<project>/chats/session-<time>-<id>.json`: one JSON object with `sessionId, projectHash, startTime, lastUpdated, messages[]`, and only messages of type `info` (`id, timestamp, type, content`). No model or tool message seen, so their shape is unknown here |
| Antigravity app, IDE and CLI (`agy`) | no | 30 local files `~/.gemini/antigravity*/brain/<id>/.system_generated/logs/transcript_full.jsonl` (`transcript.jsonl` beside it). One step per line: `step_index, source, type, status, created_at, content`; `PLANNER_RESPONSE` adds `thinking` and `tool_calls[] {name, args}`; `RUN_COMMAND` adds `exit_code`; `ERROR_MESSAGE` adds `error, error_code`. No tokens, no model, no call ids. A dialect is possible from these samples; none is written |
