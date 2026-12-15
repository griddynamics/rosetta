# transcript — Tech Specs (WHAT)

Contract: `docs/REQUIREMENTS/rosettify/TRANSCRIPT.md` (54 units, all Approved). Design: `plans/transcript/architecture-notes.md` (Option A; decisions D1-D12 settled: D1 3.4.0, D2 FR-ARCH-0016 approved, D3 `readOnly` + amended NFR-TRNS-0001, D4 CLI shape, D5-D11 as recommended, D12 raw wins / FR-TRNS-0030 reworded). HOW: `plans/transcript/transcript-PLAN.md`. Units are cited by id and not restated. "AN §n" = architecture-notes section. Root `T/` = `src/rosettify/src/commands/transcript/`.

## TLDR

- One registry tool `transcript`, with `extract | dig | lookup` routed by `runTranscript`. The CLI and MCP build the same input object (FR-TRNS-0001).
- One engine (`T/engine/run.ts`) runs stages S0 resolve → S1 discover → S2 read → S3 facts → S4 analyze → S5 render → S6 sink → S7 shape (AN §3.2; FR-TRNS-0030, 0039).
- Five dialect processors (`T/dialects/*.ts`) map raw records to `EntryFacts`. All agent knowledge is either in a dialect or in data tables (`T/tables/*.ts`; FR-TRNS-0031, 0036).
- Passes: extract and lookup take one pass. dig takes two: a scoped index, then a render in item order (AN §3.2, §3.7).
- Output: structured sections; the budget cut works on that structure (FR-TRNS-0065, 0071). Descriptors and truncation use `$`-keyed marker objects (§6.4).
- Every new input exists on all 6 layers (§5). No new runtime dependency; `node:sqlite` is lazy and opened `readOnly`.
- Diagnostics units (Draft, implemented per user request): FR-TRNS-0052, 0056, 0059, 0074-0079, 0084-0089 and amended 0003/0071/0096. Contract additions §4.1.1, dialect facts §4.3.1, shapes §6.6, 8-step cut §6.5.
- Approved amendments (§11): warning code `copied_history` (FR-TRNS-0099), thread-row `api_errors` and `failed_turns` (0061), turn `status` ok|failed|aborted|canceled (0062).

## 1. Scope and non-goals

- In: the 54 units. House units apply as cited in TRANSCRIPT.md (preamble).
- Out:
  - other sessions (FR-TRNS-0095);
  - a cost field in derived sections (FR-TRNS-0067);
  - cross-session copies (FR-TRNS-0051);
  - SQLite per-entry linking (FR-TRNS-0021, until the user approves a key);
  - jb and VS Code `transcripts` stores (FR-TRNS-0002);
  - any cache or write near stores (NFR-TRNS-0001).

## 2. NFR and architecture-significant requirements

| Unit | Spec consequence |
|---|---|
| NFR-TRNS-0001 | Files opened with flag `r` only. SQLite `new DatabaseSync(p, {readOnly: true})`; the shared read lock is allowed. No temp files next to stores. Test on a WAL-mode fixture copied without `-wal`/`-shm`: no new files, mtimes unchanged; a failed open → `sqlite_unavailable`. Research on the user's live DB uses a copy (or `readOnly` only) |
| NFR-TRNS-0002 | Byte-offset line reader; bounded state per AN §3.7. Ratio test on 18/184 MB synthetic Claude-shaped fixtures, peak RSS measured in a child process |
| NFR-TRNS-0003 | Fixtures are built by code with synthetic ids, paths and text (§9) |
| FR-ARCH-0004/0008 | Delegates never touch stdio. `node:sqlite` import wrapped so any emitted warning goes to `logger` (FR-TRNS-0021) |
| NFR-PERF-0001 | `T/index.ts` imports engine modules lazily (`await import`) so registry load stays light |
| NFR-PORT-0001 | `node:path` only; containment via `path.relative`; never split on `/`. Rules that depend on path shape (Codex store root, `<id>/subagents/`, `events.jsonl`, `twinOf`, tool-results containment) are unit-tested with `path.win32` too. Paths are echoed as given |
| NFR-STAB-0002 | Deps unchanged. Hashing uses `node:crypto`. workspace.yaml uses a minimal flat-YAML reader |
| FR-ARCH-0016 / FR-TRNS-0038 | Authored strings only in `T/errors.ts` and `T/help-content.ts`. Leakage test |
| FR-HELP-0002 | Every nested result shape is a named exported type and a dict entry. dig `record` is an open object |

## 3. Components and contracts

Layout and unit map: AN §3.1 and §4. Signatures only.

```ts
// T/index.ts
export const transcriptToolDef: ToolDef<TranscriptInput, unknown>;
async function runTranscript(i: TranscriptInput): Promise<RunEnvelope<unknown>>; // route + checks §5.3
// T/extract.ts | dig.ts | lookup.ts
export function cmdExtract(p: Params): Promise<RunEnvelope<ExtractResult>>;
export function cmdDig(p: Params): Promise<RunEnvelope<DigResult>>;
export function cmdLookup(p: Params): Promise<RunEnvelope<LookupResult>>;
// T/session/resolve.ts — S0
export function resolveSession(p: Params): Promise<ResolvedSession | TranscriptError>;   // 0002, 0012, 0016, 0017
// T/session/files.ts — S1
export function discoverSession(r: ResolvedSession, p: Params): Promise<SessionFiles>;   // 0015, 0020
// T/session/line-reader.ts — S2
export function readLines(path: string, opts?: {start?: number}): AsyncIterable<Line>;  // Line {text, line, offset, last, complete}
// T/session/sidecars/claude.ts, sidecars/copilot.ts — 0022
export function readClaudeSidecars(s: SessionFiles, p: Params, w: Warnings): Promise<ClaudeSidecars>;
export function readCopilotWorkspace(s: SessionFiles, p: Params, w: Warnings): Promise<WorkspaceMeta | undefined>;
// T/session/sqlite.ts — 0021
export function readCursorSqlite(sessionId: string, p: Params, w: Warnings, load?: () => Promise<SqliteModule>): Promise<SqliteValues | undefined>;
// T/engine/run.ts — the ONE engine
export function runEngine(spec: EngineSpec): Promise<EngineOutcome>;
// EngineSpec {session, files, params, scope: ThreadScope, profile: "full"|"index"|"search", sinks: Sink[]}
// Sink {onEntry(e: RawEntry, f: EntryFacts, v: AnalyzerView): void | "stop"; onThreadEnd?(t: ThreadView): void}
// T/engine/render.ts — S5
export function render(value: unknown, ctx: RenderCtx): unknown; // ctx {level, path, table, params, ref, omissions}
// T/engine/measure.ts
export function measure(v: unknown): Measure;   // {words, chars, lines, items?}
export function detectKind(v: unknown): DescriptorKind;
// T/engine/area.ts
export function parseArea(raw: string | string[]): AreaItem[] | TranscriptError;      // invalid_area
export function nextArea(items: AreaItem[], firstNotReturned: Ref): string;
// T/engine/positions.ts
export function comparePhys(a: PhysKey, b: PhysKey): number;
// T/engine/threads.ts
export function aliasesFor(nativeIds: string[]): Map<string, string>;   // 0041
// T/engine/overview.ts, budget.ts
export function buildOverview(s: AnalyzerState, p: Params, area?: AreaItem[]): ExtractResult;
export function cutToBudget(r: ExtractResult, budget: number, topN: number): ExtractResult;  // 0065, 0071
// T/heuristics/shell.ts, artifacts.ts
export function shellArtifacts(cmd: string): Artifact[];                // 0081
export function patchArtifacts(patch: string): Artifact[];              // 0080 method patch
export function fileRoleOf(path: string): "skill" | "rule" | undefined; // 0082
```

**Stage rules.**
- S3/S4 see raw records only. S5 runs exclude → opaque → large-field, in that order (FR-TRNS-0039).
- lookup = S5 without the large-field step (FR-TRNS-0096).
- extract renders at `overview` only the values it emits from records: prompt, spawn args, compaction fields (FR-TRNS-0030 as reworded).

**Processing order** (FR-TRNS-0051): `main`, then threads by (start, native id). Codex ancestors come before descendants.

**dig pass-1 scope:** AN §3.2.

**dig, two passes** (FR-TRNS-0090-0092; extract and lookup run the same chain once, with their own sink):

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#1f6feb","primaryTextColor":"#ffffff","primaryBorderColor":"#0b3d91","lineColor":"#8b949e","actorBkg":"#1f6feb","actorTextColor":"#ffffff","actorBorder":"#0b3d91","signalColor":"#8b949e","signalTextColor":"#8b949e","noteBkgColor":"#d29922","noteTextColor":"#000000","noteBorderColor":"#9e6a03"}}}%%
sequenceDiagram
  participant D as runTranscript/cmdDig
  participant R as resolve+discover
  participant E as runEngine
  participant X as Dialect
  participant S as IndexSink / DigEmitter
  D->>R: S0-S1 (path, agent, files, heads, aliases)
  D->>E: pass 1, profile=index, scope=area threads + owner candidates
  loop each file in processing order
    E->>X: read() → RawEntry; facts()
    E->>S: IndexSink: pair refs, owner refs (key set K), endpoint PhysKeys, byte offsets
  end
  D->>E: pass 2, area items in item order, start at recorded offsets, never read past the pass-1 byte length of each file
  loop until budget or area end
    E->>X: facts() for enrichment
    E->>S: DigEmitter: render(level) → entry; size check
  end
  S-->>D: entries, omitted, missing, next, warnings
```

## 4. Data model

### 4.1 Core types and the frozen dialect contract (`T/types.ts`, `T/dialects/types.ts`; supersedes AN §3.4)

```ts
type DialectId = "claude" | "codex" | "copilot-cli" | "copilot-vscode" | "cursor";
interface Dialect {
  id: DialectId; table: AgentTable;
  classify(first: unknown, file: string): "match" | "unsupported_store" | null;      // 0002, 0016
  mainFileOf(path: string, first: unknown): { main?: string; parentThread?: string } | null; // 0017
  twinOf?(path: string): string | null;                                             // 0012 (vscode)
  sessionId(first: unknown, path: string): string;                                  // 0012
  discover(main: string, p: Params, w: Warnings): Promise<SessionFiles>;            // 0015: files, threads, heads
  read(f: SessionFile, w: Warnings): AsyncIterable<RawEntry>;                       // 0042 positions; vscode replay
  facts(e: RawEntry, st: ThreadState): EntryFacts[];                                // per record + dialect state
  endThread(st: ThreadState): EntryFacts[];                                         // deferred facts (group usage, turn close)
  endSession?(st: SessionState): SessionFacts;                                      // e.g. copilot shutdown sums
}
interface RawEntry { file: number; line: number; offset: number; pos: string; phys: PhysKey; record: unknown; thread?: string }
interface ThreadState { nativeId: string; flags: Record<string, boolean>; priv: unknown }  // flags e.g. hasOrigin (0066)
interface EntryFacts {
  type: string; discriminators: Array<[path: string, value: string]>; role?: Role; thread?: string;
  call?: { id?: string; tool: { raw: string; name: string; ns?: string; kind: ToolKind; layer?: "call" | "item" };
           spawn?: { args: Record<string, unknown>; type?: string; model?: string }; to?: string };
  result?: { callId?: string; failed?: { method: "format" | "text-heuristic" }; spawnLink?: string /*child native id*/ };
  tokens?: { key: string; model?: string; input?: number; cache_read?: number; cache_write?: number; output?: number; reasoning?: number; context?: number };
  apiError?: true;                                                                  // 0068 <synthetic>
  time?: { iso: string; offset?: string; approx?: true };
  turn?: { start: { prompt: unknown; origin?: string; key?: string } } | { injected: string }
       | { end: { key?: string; status?: "ok" | "failed" | "aborted" | "canceled"; duration_ms?: number } };
  message?: { dir: "sent" | "received"; peer?: string };                           // 0061
  copyKey?: string; artifacts?: Artifact[];
  hook?: { event: string; name?: string; ok?: boolean; duration_ms?: number; key?: string; phase?: "start" | "end" };
  skill?: { name?: string; state: "loaded" | "available"; names?: string[] }; rule?: { path: string };
  compaction?: { pre?: number; post?: number };
  session?: { cwd?: string; model?: string; version?: string; effort?: string; role?: string; name?: string };
}
interface SessionFacts { tokens?: Omit<NonNullable<EntryFacts["tokens"]>, "key">; models?: string[]; context_snapshot?: number }
```

Every §4.3 row maps to one field above: turn start/injected/end → `turn`; messages → `message`; API errors → `apiError`; shutdown sums → `SessionFacts`. The contract is drafted in S3a/S3b, proven on the real Claude dialect (S4) and Codex (S5), and frozen at the end of S5. During the parallel dialect group (S8a ∥ S8b) only S8a applies contract patches; S8b requests them through the orchestrator (PLAN "Contract patch path").

#### 4.1.1 Contract additions for the diagnostics units (land in S3b, before S4; additive; frozen with the rest at the end of S5)

```ts
type CallRole = "wait" | "sleep" | "status" | "ask_user" | "plan";               // 0052 (assigned by the engine from table.callRoles)
interface EntryFacts {                         // added fields only
  call?: { …; shellVerb?: string;              // leading verb of a shell command (role lookup "shell:<verb>", 0052)
           inputKey?: string;                  // normalized input, whitespace collapsed; engine stores only a 64-bit hash (0078)
           timeoutMs?: number;                 // timeout found in the input (timeout_ms, timeout) (0078)
           spawn?: { …; promptWords?: number; mode?: string } };                  // 0085 (fork_context / fork_turns / fork agent)
  result?: { …; outputChars?: number; opaqueChars?: number;                      // 0075 (text the model received)
             errorText?: string;               // first non-empty line of the error text, ≤ 500 chars, only when failed (0079)
             timedOut?: true; isError?: boolean };                               // 0078 timeout return; 0084 answered = result && !isError
  intervention?: { kind: "interrupt" | "rejected_call" | "mid_turn_message"; method: "format" | "text-heuristic" | "heuristic" }; // 0084
  block?: { kind: "permission_denial" | "hook_block"; unverified?: true };       // 0079 facets
  plan?: { mode: "snapshot"; items: Array<{ id?: string; text: string; status: string }> }
       | { mode: "event"; op: "create" | "update"; id: string; text?: string; status?: string };           // 0086
  instruction?: { kind: "skill" | "rule" | "agent_definition" | "hook_context"; name?: string; chars: number }; // 0087
  assistantText?: { words: number; chars: number; lines: number; kind: DescriptorKind };                   // 0059, 0088 (no text kept)
  durations?: Partial<Record<"thinking_ms" | "ttft_ms" | "turn_ms" | "api_total_ms" | "request_total_ms", number>>; // 0077 recorded
  turn?: … | { end: { …; errorText?: string } };                                 // 0079 cursor turn-level signature
}
interface AgentTable {                         // added fields only
  callRoles: Record<string /*normalized tool | "shell:<verb>"*/, CallRole>;      // 0052
  instructionPaths: string[];                  // field paths searched by lookup even when excluded (0096)
  notificationKinds: string[];                 // injected kinds that end a wait_subagents gap (0077)
}
```

- New `Metric` values (FR-TRNS-0070): `tool_output_chars, context_jumps, time_breakdown, cache_reuse, interrupt, rejected_call, mid_turn_message, permission_denial, hook_block, hook_context, agent_definition, fork_mode, assistant_text`.
- **Memory** (NFR-TRNS-0002):
  - identical-call keys are kept as hashes per thread;
  - error signatures are normalized at fact time; only the signature string is kept;
  - plan snapshots keep the previous list per thread only;
  - read sets per thread hold paths with first ref (0085);
  - every list is capped at `top_n` at collection.


| Type | Fields | Units |
|---|---|---|
| `Ref` | `thread` (native id), `pos`. Output form `<alias>:<pos>` | 0040 |
| `PhysKey` | `[fileIdx, line, part]`, with `part` = -1 for request-level | 0042, 0092 |
| `AreaItem` | `{alias, from?, to?}` (+ resolved `PhysKey`s) | 0092 |
| `Role` | `prompt, injected, model_call, tool_call, tool_result, message, hook, compaction, spawn, metadata` | 0036 |
| `Artifact` | `{kind: file\|url\|query\|skill\|rule\|mcp\|subagent\|git, value, op?: read\|write\|edit\|delete\|list\|search\|copy\|move\|create, method: native\|patch\|format\|shell-heuristic, layer?: call\|item, shared?: true}` | 0080-0082 |
| `Warning` | `{code, message, first_ref?, count?, threads?}` | 0037 |
| `Descriptor` | §6.4 | 0033 |
| `Params` | resolved inputs with defaults (§5) | 0003 |

### 4.2 Table schema (`T/tables/<agent>.ts`, data only; FR-TRNS-0031, 0035, 0036, 0070)

```ts
interface AgentTable {
  discriminators: Array<{path: string; when?: {path: string; value: string}}>; // e.g. subtype only when type=system
  knownTypes: Record<string /*path*/, Record<string /*value*/, Role>>;
  toolAliases: Record<string, string>;                 // Cursor ReadFile→Read, rg→Grep, …
  toolKinds: Record<string /*normalized*/, ToolKind>;  // read|write|edit|search|list|shell|fetch|websearch|skill|spawn|message|mcp|plan|other
  toolInputKeys: Record<ToolKind, string[]>;           // e.g. read: ["file_path","path"]
  exclude: Record<"overview" | "truncated" | "full", string[]>; // path syntax `a.b[].c`, relative to the record
  opaquePaths: string[];
  injectedKinds: Record<string /*tag|origin kind*/, string /*label*/>;
  capabilities: Record<Metric, "recorded" | "not_recorded" | {switch: SwitchName}>;
}
```

- Shared tables:
  - `T/tables/shell.ts`: verb lists per op, interpreters, URL verbs, git (FR-TRNS-0081);
  - `T/tables/files.ts`: `SKILL.md`, `AGENTS.md`, `CLAUDE.md`, `*.instructions.md`, `copilot-instructions.md`, `rules/` (FR-TRNS-0082).
- `Metric` = `tokens | model | model_calls | per_call_input | per_call_context | timestamps | tool_durations | hooks | per_call_failures | tool_results | context_pct | spawn_depth | finished | request_shape | persisted_output | session_name | summary | client | workspace_folder`. The values per store are FR-TRNS-0023's table.
- **Row builder rule** (FR-TRNS-0070):
  - `recorded` → emit the metric, 0 included.
  - anything else → omit it, plus one `not_recorded` warning naming the threads and the reason (`format` or the switch).
- **Data, not code** (FR-TRNS-0036): a new type with an existing role, a new alias, or a new exclude/opaque path is a row edit with no code change. A test enforces this (§9).

### 4.3 Per-dialect fact mapping (profile § cited; "→" = source of the fact)

| Fact | claude | codex | copilot-cli | copilot-vscode | cursor |
|---|---|---|---|---|---|
| sniff (0016) | first `type` ∈ table | first `type` `session_meta` | name `events.jsonl` + first `type` `session.start` | `.jsonl` line 1 `kind` 0, or `.json` with `sessionId`+`version` | `role` user/assistant + `message.content[]`, or `type` `turn_ended` |
| session id (0012) | file stem | `session_meta.session_id` ?? `.id` | `session.start.data.sessionId` | `sessionId` | file stem |
| threads (0015, 0050) | file per thread; sub id = `agentId` = `agent-<id>` | `session_meta.id` per file; store scan, first record only | inline: top-level `agentId` (= `task` `toolCallId`) | inline: part `subAgentInvocationId` = parent part `toolCallId` | file per thread, `<id>/subagents/*.jsonl` |
| not main (0017) | under `subagents/` | `parent_thread_id` or `source.subagent` | — | — | under `<id>/subagents/` |
| position (0042) | line | `ordinal`, else `f<k>l<n>` | line | `i` / `i.j` after replay | line |
| discriminators (0036) | `type`; `subtype`@system; `attachment.type`; `message.content[].type` | `type`; `payload.type`; `payload.item.type` | `type` | part `kind` (absent = `markdown`); `toolSpecificData.kind` | `role`\|`type`; `message.content[].type` |
| turn start (0066) | per 0066 (thread-end fallback, AN §3.3) | `task_started` ↔ `task_complete`/`turn_aborted` by `turn_id`; prompt = `UserMessage` item | `user.message` | request | user text with `<user_query>` |
| injected (0066) | `isMeta`, `origin.kind` ≠ human, `<system-reminder>`/tagged strings, `queued_command` attachment (counted, not a prompt) | user/developer message with leading tag (tag = kind) | `system.message` | — | wrapper tags (`<timestamp>`, `<git_status>`, …) |
| call / result (0036) | `tool_use{id,name,input}` / `tool_result{tool_use_id,is_error}` + `toolUseResult` | `function_call`/`custom_tool_call` `call_id` (+`namespace`) / `*_output`; items `CommandExecution`, `FileChange`, `McpToolCall`, `WebSearch` (layer item) | `tool.execution_start` / `_complete` by `toolCallId` | part `toolInvocationSerialized` `toolId`/`toolCallId`; args in `result.metadata.toolCallRounds[].toolCalls[]` | `tool_use{name,input}`; no id, no result |
| failed (0073) | `is_error` (format) | output text (text-heuristic); item status/exit_code (format) | `success` false | `resultDetails.isError`; request `errorDetails`/`isCanceled` → turn status | `turn_ended` error/aborted → turn status |
| model call + tokens (0068) | per `message.id` group, last record; `<synthetic>` → `api_errors` | `token_usage_record.response_id`, else deduped `token_count`; model = `turn_context.model` of the turn | distinct `assistant.message.messageId`, `outputTokens`; session = Σ `session.shutdown` | `toolCallRounds` length; `result.metadata.promptTokens/outputTokens`; `modelId` ?? `resolvedModel` | not recorded |
| time (0069) | `timestamp` | `timestamp`; `duration_ms` | `timestamp` | `timestamp` epoch ms; `result.timings.totalElapsed` | `<timestamp>` tag, approximate, offset kept |
| spawn (0050, 0063) | `Agent` call; link `toolUseResult.agentId` (or meta `toolUseId`); args `subagent_type`, `run_in_background`, `model` | `spawn_agent`; child `parent_thread_id`, then output `agent_id`; args `fork_context`/`fork_turns`, `agent_type`, `model` | `task` call; `subagent.started` | part `toolSpecificData.kind` subagent | `Task`/`Subagent`/`CallDynamicTool`(toolName `Task`); spawn ref null |
| copy key (0051) | `uuid` | `turn_id` ∈ ancestor turns; `subagent_history_start_ordinal` confirms; owner ref = owner thread + same ordinal | — | — | — |
| artifacts (0080) | Read/Write/Edit `file_path`; Bash `command` (shell); `bashEditDiff.changedFiles` (format); WebFetch `url`; WebSearch `query`; `mcp__*` | `apply_patch` (patch); `FileChange.changes`, `parsed_cmd` (format); `exec_command.cmd` (shell); `exec` JS not parsed; `web_search_call`; `view_image.path` | view/glob/rg paths; bash `command` (shell); `shellToolInfo.possiblePaths`/`hasWriteFileRedirection` (format) | `toolCalls[].arguments` paths; terminal `commandLine.original` (shell) | Read/Write/StrReplace/Delete `path`; Shell `command`; ApplyPatch string (patch); WebFetch `url`; WebSearch `search_term` |
| skills (0082) | `Skill` call; meta body "Base directory for this skill"; `skill_listing.names` (available) | `<skill>`-tagged user message; `skills_instructions`, `world_state` skills (available) | `skill` call | `message.parts[]` kind prompt | `<manually_attached_skills>` |
| rules (0082) | `instructions`, `nested_memory` attachments | `world_state.state.agents_md` | — | `variableData.variables[]` instruction ids; `modeInfo` | — |
| (all) | + reads of `SKILL.md` / rule files (`T/tables/files.ts`) | same | same | same | same |
| hooks (0083) | `hook_success`, `async_hook_response`, `hook_additional_context`, `hook_cancelled`, `stop_hook_summary` | not recorded; `HookPrompt` item listed | `hook.start`/`hook.end` by `hookInvocationId` | part `kind` hook | not recorded |
| messages (0061) [inferred table data; validated by oracle questions added in O1] | sent = `SendMessage` calls; received = `origin.kind` peer | `agent_message` author/recipient; `send_message`/`followup_task` | — (not recorded) | — | — |
| compaction (0068) | `compact_boundary.compactMetadata.preTokens/postTokens` | `compacted`, item `ContextCompaction` | `session.compaction_complete` pre/post | — | — |
| session (0060, 0061) | `cwd`, `version`, `message.model`, `effort` | `session_meta.cwd/cli_version`, `agent_role`, `turn_context.effort` | `session.start.data.context`, `copilotVersion`, `selectedModel` | `modelId` | SQLite only |
| sidecars (0022) | `agent-*.meta.json`; `<id>/tool-results/` | — | `workspace.yaml` | `<hash>/workspace.json` | `state.vscdb` (0021) |

- Sources: `agents/TEMP/transcript/formats-*.md` §1-9; `oracle-qa/README.md` wins where they differ.
- **Stateful rules** (AN §3.3) live in the dialect `ThreadState`: Claude group, Codex `token_count` total and seen ordinals, Copilot shutdown sums.

#### 4.3.1 Diagnostics facts per dialect (FR-TRNS-0052, 0059, 0075-0079, 0084-0089; "nr" = not recorded per FR-TRNS-0070)

| Fact | claude | codex | copilot-cli | copilot-vscode | cursor |
|---|---|---|---|---|---|
| callRoles (table) | `Monitor` wait; `AskUserQuestion` ask_user; `TodoWrite`/`TaskCreate`/`TaskUpdate` plan; `shell:sleep` | `wait_agent`, `wait` wait; `list_agents` status; `request_user_input` ask_user; `update_plan` plan; `shell:sleep` | `shell:sleep` (other rows in S10) | `vscode_askQuestions` ask_user; `manage_todo_list` plan | `AskQuestion` ask_user; `TodoWrite` plan; `shell:sleep` |
| plan facts | TodoWrite snapshot; TaskCreate/TaskUpdate events | `update_plan` snapshot | — | `manage_todo_list` snapshot | `TodoWrite` snapshot |
| intervention | `interruptedMessageId` interrupt; `permissionDecision` reject by user → rejected_call; `queued_command` → mid_turn_message (heuristic) | `turn_aborted` reason interrupted | `abort` reason user_initiated | `isCanceled` interrupt; tool part without `isConfirmed` → rejected_call (unverified) | `turn_ended` error starting `User aborted` (text-heuristic); consecutive user records → mid_turn_message (heuristic) |
| block | `toolDenialKind`, `permissionDecision` reject → permission_denial; `stop_hook_summary.preventedContinuation`, `hook_cancelled` → hook_block | nr | `permission.completed` deny → permission_denial (unverified) | nr | nr |
| instruction | Skill bodies, `instructions`/`nested_memory` (skill/rule); `hook_additional_context` hook_context | `<skill>` msgs, `agents_md` (skill/rule); `multi_agent_role` agent_definition | `skill`; `hook.end` output hook_context | prompt files (rule); hook part `systemMessage` hook_context | `<manually_attached_skills>` |
| instructionPaths (table) | `attachment.systemPrompt[]`, `hook_additional_context.content`, `instructions` content | `session_meta.base_instructions.text`, developer message text, `turn_context…developer_instructions` | `system.message.data.content`, `hook.end.data.output` | `variableData.variables[].value`, hook `systemMessage` | — |
| outputChars | `tool_result.content` | call-layer `*_output.output` | `tool.execution_complete.result.content` | `resultDetails` output | nr |
| errorText | `tool_result` content when `is_error` | output text / item error | `data.error` | `resultDetails` output | `turn_ended.error` (turn level) |
| assistantText | `text` blocks | `message` role assistant | `assistant.message` non-empty `content` | markdown parts | assistant `text` parts |
| durations | `thinkingDurationMs` | `time_to_first_token_ms`, `duration_ms` | `totalApiDurationMs` | `result.timings.totalElapsed` | nr (breakdown nr) |
| spawn prompt/mode | `Agent.prompt` words; fork agents (mode `fork`) | `spawn_agent.message` words; `fork_context`/`fork_turns` | `task.prompt` words; mode nr | subagent `prompt` words; mode nr | `Task.prompt` words; mode nr |
| timeoutMs | `Monitor.timeout_ms`, Bash `timeout` | `timeout_ms` | nr | nr | `block_until_ms` |
| notificationKinds (table) | `task-notification`, `peer` | `subagent_notification` | — | — | — |
| cache (0089) | recorded | recorded | nr | nr | nr |

Values marked unverified carry `unverified: true`; the S10 loop confirms or removes them (table edits, logged).

## 5. Input surface: every input on every layer (FR-TRNS-0003; MEMORY "Adding A Command Input Field…")

### 5.1 Layers
1. `CommandInput` (`src/rosettify/src/registry/types.ts`), with `TranscriptInput extends CommandInput {}`.
2. `inputSchema` (`T/schemas.ts`, generated from `TRANSCRIPT_PARAMS` in `T/params.ts`).
3. Delegate checks (`T/index.ts`, §5.3).
4. CLI (`src/rosettify/src/frontends/cli.ts`, rows generated from `TRANSCRIPT_PARAMS`).
5. MCP: the same named fields, via the registry (no `mcp.ts` change).
6. Help (`T/help-content.ts`, inputs listed with defaults from `TRANSCRIPT_PARAMS`; 0003.AC3).

`TRANSCRIPT_PARAMS` is the single source for layers 2, 4 and 6. A unit test asserts that every row appears in `inputSchema`, `CommandInput` (typecheck fixture), the CLI rows and help.

### 5.2 Table

| Field | Type (L1 / L2 JSON) | Default | Subcommands | CLI (L4) | Unit |
|---|---|---|---|---|---|
| `subcommand` | string / string `enum [extract,dig,lookup]` | — | all | `transcript <sub>` | 0001 |
| `agent` | string / string (no enum) | required | all | positional 1 | 0002 |
| `path` | string / string | required | all | positional 2 | 0012 |
| `area` | string \| string[] / `oneOf[string,array<string>]` | whole session | dig (req), extract, lookup | dig: trailing positional(s) `<area...>`; extract/lookup `--area <items>` (one value, repeatable) | 0092, 0072, 0096 |
| `query` (reused) | string | required unless `probes` | lookup | optional positional 3 `[query]`, ONE argument (quote multi-word queries); `allowUnknownOption` | 0095, 0096, 0097 |
| `level` | string / string (no enum) | `truncated` | dig | `--level <l>` | 0090 |
| `codex_root` | string | from `path` | all | `--codex-root <dir>` | 0015 |
| `large_words` / `large_chars` | number / integer | 100 / 1000 | all | `--large-words <n>` / `--large-chars <n>` | 0032 |
| `truncate_words` | number / integer | 100 | dig, lookup | `--truncate-words <n>` | 0034, 0096 |
| `exclude_add` / `exclude_remove` | string \| string[] / `oneOf` | [] | all | `--exclude-add <paths>` / `--exclude-remove <paths>` (one value each, repeatable) | 0031 (D5: flat, applies to the call's level) |
| `budget_bytes` | number / integer | extract 25000, dig 32000 | extract, dig | `--budget-bytes <n>` | 0065, 0091 |
| `collapse_min` | number / integer | 2 | extract | `--collapse-min <n>` | 0062 |
| `top_n` | number / integer | 20 | extract | `--top-n <n>` | 0063, 0071 |
| `gap_seconds` | number / integer | 60 | extract | `--gap-seconds <n>` | 0069 |
| `sections` | string \| string[] / `oneOf` | every section | extract | `--sections <names>` (one value, repeatable) | 0056 (unknown name → `invalid_parameter`) |
| `path_classes` | string (JSON) \| object[] / `oneOf[string,array]` | [] | extract | `--path-classes <json>` | 0075, 0087 (bad item → `invalid_parameter`; glob, first match wins) |
| `include_sqlite` | boolean | false | all | `--include-sqlite` | 0021 |
| `sqlite_path` | string | per 0021 | all | `--sqlite-path <file>` | 0021 |
| `include_subagent_meta` / `include_tool_results` / `include_workspace_meta` | boolean | false | all | `--include-subagent-meta` / `--include-tool-results` / `--include-workspace-meta` | 0022 |
| `regex` | boolean | false | lookup | `--regex` | 0096 |
| `kind` (reused) | string | none | lookup | `--kind <type>` | 0096 |
| `tool` | string | none | lookup | `--tool <name>` (normalized tool name) | 0096 (amended) |
| `role` | string | none | lookup | `--role <role>` (entry role or call role) | 0096 (amended) |
| `probes` | string (file path or inline JSON) \| object[] / `oneOf[string,array]` | none | lookup | `--probes <path\|json>` | 0097 (> 200 → `invalid_parameter`; malformed → `invalid_probe`) |
| `max_matches` | number / integer | 50 | lookup | `--max-matches <n>` | 0096 |

**CLI rules.**
- List options are not variadic: each occurrence takes one value, split on `,` and whitespace; repeats accumulate (commander collect). So `lookup claude <path> --area s01 "git push"` keeps `git push` as the query (e2e test). Only dig's area is a variadic positional, and it is last (FR-CLI-0005).
- `exclude_add`/`exclude_remove` apply to the call's effective level: extract `overview`, dig its `level`, lookup `truncated` (FR-TRNS-0096). This satisfies the table's "per level" wording (D5).
- Numbers: `Number(tok)`; when the result is NaN, the raw string is passed so dispatch reports a type error.
- Only the flags of the subcommand are registered on it.
- Add a `transcript --help` precheck like the specs one (`cli.ts:527`).
- No subcommand → `dispatch(transcriptToolDef, {})`. Unknown subcommand (e.g. `summary`) → fallthrough to the delegate like `cli.ts:476-494`, which returns the usage error (FR-TRNS-0001.AC3).

### 5.3 Delegate check order (`runTranscript`; FR-TRNS-0099)
1. No `subcommand` → `ok(helpContent)` (D9).
2. `agent`, `path` absent → `err("missing required field: <f>", true)`.
3. `agent` ∉ 4 → `unsupported_agent: <value> | valid: claude, codex, copilot, cursor` (FR-TRNS-0002.AC1).
4. Any positive-integer field ≤ 0 → `invalid_parameter` naming the field.
5. dig: `area` absent → missing required field; `level` ∉ {truncated, full} → `invalid_level`.
6. lookup: empty or absent `query` with no `probes` → `missing_query`; `regex` (or a probe's `regex`) not compilable → `invalid_regex` (probe: `invalid_probe`); `probes` checks per §6.7; `role` not a known entry or call role → `invalid_parameter`.
7. `area` grammar → `invalid_area`.
8. S0 (`resolveSession`): `path_not_found` (`path` or `codex_root`), `invalid_path`, `unsupported_store`, `agent_mismatch`, `not_main_file`.

Unknown alias and start-after-end across mixed Codex forms → `invalid_area` after the pass (D6).

Error string form: `<code>: <detail>` (as `runSpecs`). Help is attached per the FR-TRNS-0099 table.

## 6. Output shapes (named types; FR-HELP-0002)

Output types live in `T/output-types.ts` (shapes written by S1; S6/S7 extend). The `schemas` dict entries and `transcriptToolDef.outputSchema` (envelope shape as in `specsToolDef`) are written by S1. S9 checks completeness; it does not author them.

### 6.1 `ExtractResult` (0060-0072)
- `session: TranscriptSession`, with fields:
  - `agent, session_id, store? ("cli"|"vscode"), cwd?`;
  - `files: FileRead[{path, bytes, lines}]`;
  - `models[], versions[]`;
  - `start?, end?, wall_s?, start_offset?, approx?`;
  - `switches: Switches`;
  - `sqlite?: SqliteValues{model?, context_pct?, created?, updated?, tool_results?, tool_errors?}`;
  - `workspace?: WorkspaceMeta`.
- `threads: ThreadRow[]`, with fields:
  - `alias, id, role?, models[], effort?, parent?, spawn_ref (null allowed), refs ("<alias>:<first>-<last>")`;
  - `turns, model_calls?, tokens?: TokenUsage[{model, input?, cache_read?, cache_write?, output?, reasoning?}]`;
  - `peak_context?: {tokens, ref}, first_call?: {input?, cache_read?}`;
  - `start?, end?, span_s?, tool_calls, failed_calls?: FailedCount{count, by_method{format?, "text-heuristic"?}}`;
  - `layers?: {call: LayerCount, item: LayerCount}` (codex);
  - `msgs_sent?, msgs_received?`;
  - `failed_turns?` (failed or aborted turns), `api_errors?` (Claude `<synthetic>` groups; omitted elsewhere per FR-TRNS-0070) (FR-TRNS-0061);
  - `time?: TimeBreakdown{model_s, tool_s, wait_subagents_s, wait_user_s, unexplained_s, active_s, recorded?: Record<string, number>}` (0077; uncut);
  - `subtree: SubtreeTotals{tokens, model_calls, tool_calls, active_s?}` (0085; uncut);
  - `output_chars?: OutputChars{by_class: Record<class, n>, by_tool: FacetItem[]}` (0075; removed at cut step 4);
  - `cache_read_share?` (0089); `last_text?: {descriptor: Descriptor, ref}` (0088; uncut).
- `turns: Record<alias, TurnRow[]>`, with fields:
  - `refs, start?, duration_s?, origin?`;
  - `status?`: `ok | failed | aborted | canceled` per FR-TRNS-0073, where recorded (FR-TRNS-0062);
  - `assistant_texts, last_text_ref?` (0059); `time?: TimeBreakdown` (0077); `output_chars?: OutputChars` (0075). These go with the turn rows (cut steps 3 and 5).
  - `prompt?: string | Descriptor, injected?: Record<kind, count>`;
  - `model_calls?, tokens?: TokenClasses, calls_per_model_call?: {max, mean}, spawned?: alias[]`;
  - `calls: (CallItem{tool, ref, failed?} | CollapsedRun{tool, count, failed, refs})[]`.
  - After cut step 5: `turn_ranges: Record<alias, TurnRange[{refs, turns, model_calls?, tokens?, tool_calls, failed}]>` (D8: ≤ `top_n` ranges).
- `gaps: Record<alias, Gap[{s, from, to, next_role?, next_reasoning_tokens?, next_thinking_ms?}]>` (0069, 0077); after step 1, `gap_counts: Record<alias, n>`.
- `aggregates: {session: Aggregates, threads?: Record<alias, Aggregates>}`. `Aggregates` holds the lists below. Each item has `count`, `refs[] (≤ top_n)` and `omitted`; lists are sorted by count descending:
  - `files: FileAgg{path, op, methods[], read_chars?, shared?}`;
  - `tools: ToolAgg{tool, failed, layer?}` (`count` = calls);
  - `skills_loaded: SkillAgg{name, methods[]}`, `skills_available: SkillAvailable{names[], count}`;
  - `rules: RuleAgg{path, methods[]}`;
  - `hooks: HookAgg{event, name?, runs, failed, duration_ms?}`;
  - `web: WebAgg{kind: url|query, value}`;
  - `mcp: McpAgg{server, tool, failed}`;
  - `spawns: SpawnAgg{alias?, type?, model?, args?}`.
  - After step 4: `aggregates.threads` dropped. After step 6: `refs` dropped. After step 7: items beyond `top_n` folded into `omitted_items`.
- `compactions` moved under `diagnostics` (§6.6); after step 8, `compaction_counts`.
- `stats`, `facets`, `diagnostics`: §6.6.
- `sections` (0056): only the named top-level sections are returned, plus `warnings`; the budget applies to the selected sections.
- `warnings: Warning[]` (never cut, 0064); `cut: CutEntry[{removed, call: {subcommand, area?}}]`; `overflowed: boolean`.

Example (tiny Claude session, abridged):
```json
{"session":{"agent":"claude","session_id":"00000000-0000-4000-8000-000000000001","files":[{"path":"/tmp/x/00000000-0000-4000-8000-000000000001.jsonl","bytes":5703,"lines":17}],"models":["model-a"],"versions":["2.1.300"],"start":"2026-01-01T10:00:00.000Z","end":"2026-01-01T10:04:10.000Z","wall_s":250,"switches":{"include_sqlite":false,"include_subagent_meta":false,"include_tool_results":false,"include_workspace_meta":false}},
 "threads":[{"alias":"main","id":"00000000-0000-4000-8000-000000000001","models":["model-a"],"spawn_ref":null,"refs":"main:1-17","turns":1,"model_calls":3,"tokens":[{"model":"model-a","input":120,"cache_read":9000,"cache_write":800,"output":400}],"peak_context":{"tokens":9920,"ref":"main:15"},"tool_calls":2,"failed_calls":{"count":0,"by_method":{}},"failed_turns":0,"api_errors":0}],
 "turns":{"main":[{"refs":"main:3-17","duration_s":248,"status":"ok","origin":"human","prompt":"fix the typo in README","injected":{"system-reminder":1},"model_calls":3,"calls":[{"tool":"Read","ref":"main:5"},{"tool":"Edit","ref":"main:9"}]}]},
 "gaps":{"main":[{"s":75,"from":"main:9","to":"main:11"}]},
 "aggregates":{"session":{"files":[{"path":"README.md","op":"read","methods":["native"],"count":1,"refs":["main:5"],"omitted":0}],"tools":[{"tool":"Read","failed":0,"count":1,"refs":["main:5"],"omitted":0}]}},
 "warnings":[],"cut":[],"overflowed":false}
```

### 6.2 `DigResult` (0090-0092)
- `entries: DigEntry[{ref, type, role?, pair?, tool?, artifacts?, copied? (owner ref), record}]`
- `omitted: Omission[{type, path, count}]`
- `missing: string[]`
- `next?: string`
- `warnings`

```json
{"entries":[{"ref":"main:5","type":"assistant","role":"tool_call","pair":"main:6","tool":"Read","artifacts":[{"kind":"file","value":"README.md","op":"read","method":"native"}],"record":{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read","input":{"file_path":"README.md"}}]}}},
 {"ref":"main:6","type":"user","role":"tool_result","pair":"main:5","record":{"type":"user","toolUseResult":{"file":{"content":{"$truncated":{"head":"# Demo …","words_left":962,"chars_left":5400}}}}}}],
 "omitted":[{"type":"assistant","path":"message.content[].signature","count":1}],"missing":[],"next":"main:7-17","warnings":[]}
```

### 6.3 `LookupResult` (0095-0096)
- `total`
- `matches: LookupMatch[{ref, type, path, snippet}]`
- `missing?`
- `warnings`

A copied entry is reported under its owner ref (D6). Field paths in `table.instructionPaths` are searched even when the `truncated` exclude list omits them (FR-TRNS-0096 amended).

```json
{"total":140,"matches":[{"ref":"s01e9dd6b:40","type":"user","path":"toolUseResult.stdout","snippet":"… To example.test:demo.git  main -> main"}],"warnings":[]}
```

### 6.4 Value markers (0033-0035)
- `Descriptor` = `{"$descriptor":{kind, words, chars, lines, items?, ref}}`.
- Truncated string = `{"$truncated":{head, words_left, chars_left}}`.
- Truncated array = kept items + trailing `{"$more":{"items_left":n}}`.
- Truncated object = kept keys + key `"$more":{"items_left":n}`.
- Opaque → `Descriptor` at every level.
- **Measurement** (0032): containers are measured over the dense JSON of their rendered children; words are counted over the strings they hold; a string that holds JSON is measured as one string.
- **Kind** (0033):
  - `diff`: lines start with `--- `/`+++ `/`@@`/`diff --git`/`*** Begin Patch`;
  - `base64`: `data:` prefix, or ≥256 chars of `[A-Za-z0-9+/=_-]` with no whitespace;
  - `json`: an array or object, or a string whose trimmed first char is `{` or `[` and that parses (parse only such strings);
  - `binary`: a C0 control character other than `\t\n\r`.

### 6.5 Budget mechanics
- extract (0065, 0071; AN §3.6): measure `Buffer.byteLength(JSON.stringify(result))` after each step and stop when ≤ budget. If it is still over after step 8 → `overflowed:true` plus one `budget_exceeded` warning. Steps (FR-TRNS-0071 amended):
  1. gap lists → `gap_counts`;
  2. `diagnostics.ledger[*].timeline` and `diagnostics.instructions[*].loads` → per-thread counts (by kind for instructions);
  3. subagent turn rows → none;
  4. `aggregates.threads`, thread-row `output_chars`, `diagnostics.spawn_rows` → none;
  5. main turn rows → `turn_ranges` (D8);
  6. `refs` in aggregates and diagnostics lists → counts only;
  7. items beyond `top_n` per aggregate/diagnostics list → `omitted_items`;
  8. `diagnostics.compactions` → `compaction_counts`.
- Uncut part: session, stats, facets, thread rows (with time, subtree, last_text), turn ranges, session aggregates and diagnostics lists (first `top_n`, counts only), gap/compaction/timeline counts, warnings, `cut`.
- dig (0091, D11): pass 2 reads no file past the byte length pass 1 read, so a line appended between passes is not returned in this call (test with an injectable hook). Sizes are summed per rendered entry plus the size of `warnings`/`missing`/`next`. Rendering stops before the entry that would exceed the budget; the first entry is always returned; `next` = `nextArea(...)`.

### 6.6 `stats`, `facets`, `diagnostics` (FR-TRNS-0074-0079, 0084-0089; area-aware per 0072)
- `stats: TranscriptStats`:
  - `threads, turns, prompts, injected, model_calls, tool_calls, failed_calls, failed_turns`;
  - `file_reads, file_writes, file_edits, file_deletes, distinct_files, web_requests, mcp_calls, skills_loaded, hook_runs, subagents`;
  - `tokens: TokenClasses, wall_s, active_s?, wait_user_s?, tool_output_chars?`;
  - `repeated_calls, failure_runs, rewritten_files, polling_calls`;
  - `interventions?: Record<kind, n>`;
  - `ledger_items, ledger_completed, ledger_open_at_end, files_created, files_modified, files_deleted`.
  - Unrecorded fields are omitted (FR-TRNS-0070).
- `facets: Record<Dimension, FacetItem[{value, count, distinct?}]>`.
  - Dimensions: `tool, record_type, role, file_op, method, model, thread, skill, rule, hook_event, mcp_server, web_host, injected_kind, failed_tool, permission_denial, hook_block, intervention_kind`.
  - Beyond `top_n`, the rest folds into `{value:"other", count, distinct}`.
- `diagnostics: Diagnostics`, each list top_n with `omitted`:
  - `output_by_class: ClassOutput[{class, chars, refs}]` (0075);
  - `context_jumps: ContextJump[{ref, increase, cause_ref?, method:"heuristic"}]` (0076);
  - `repeated_calls: RepeatedCall[{tool, thread, count, refs}]`, `failure_runs: FailureRun[{thread, length, tools[], refs}]`, `rewritten_files: RewrittenFile[{path, count, refs}]`, `polling: PollingRun[{thread, count, roles[], timeouts_ms[], timed_out?, refs}]` (0078);
  - `failure_signatures: FailureSignature[{signature, count, first_ref, threads}]` (0079);
  - `interventions: Intervention[{kind, thread, turn?, ref, answered?, method}]` (0084);
  - `spawn_rows: SpawnRow[{child, prompt_words?, mode?, first_call?: {input, cache_read}, rereads: {count, refs}}]`, `cross_thread_reads: CrossThreadRead[{path, threads[], reads, refs}]` (0085);
  - `ledger: Record<alias, Ledger{created, completed, open_at_end, timeline: LedgerEvent[{item, status, ref}]}>` (0086);
  - `instructions: Record<alias, InstructionTimeline{loads: InstructionLoad[{kind, name?, turn?, ref, chars}], duplicates: InstructionDup[{kind, name, count, refs}]}>`, `no_hook_context: alias[]` (0087);
  - `outcome: Outcome{files: OutcomeFile[{path, state: created|modified|deleted, methods[], ref}], omitted}` (0088);
  - `cache_drops: CacheDrop[{ref, prev_ref, drop, cause?: "model_change"|"compaction"}]` (0089);
  - `compactions: Record<alias, Compaction[{ref, pre?, post?}]>` (0068).
- A list that a format cannot produce is omitted, with one `not_recorded` warning.

```json
{"stats":{"threads":2,"turns":3,"prompts":3,"model_calls":41,"tool_calls":37,"failed_calls":2,"failed_turns":0,"file_reads":14,"distinct_files":9,"wall_s":912,"active_s":640,"wait_user_s":272,"tool_output_chars":88210,"repeated_calls":1,"polling_calls":4,"ledger_items":5,"ledger_completed":4,"ledger_open_at_end":1,"files_created":1,"files_modified":3,"files_deleted":0,"tokens":{"input":5200,"cache_read":810000,"cache_write":42000,"output":9100}},
 "facets":{"tool":[{"value":"Bash","count":21},{"value":"Read","count":9}],"intervention_kind":[{"value":"user_question","count":1}]},
 "diagnostics":{"output_by_class":[{"class":"instruction","chars":40100,"refs":["main:12","s0a1b2c3d:7"],"omitted":0}],"failure_signatures":[{"signature":"Bash: Error: ENOENT: no such file <path>","count":2,"first_ref":"main:30","threads":["main"]}],"polling":[{"thread":"main","count":4,"roles":["wait"],"timeouts_ms":[600000],"refs":"main:40-55"}],"outcome":{"files":[{"path":"src/a.ts","state":"modified","methods":["native"],"ref":"main:61"}],"omitted":0}}}
```

### 6.7 Probes (FR-TRNS-0097, 0098; lookup)

**Probe file schema** (`TranscriptProbe[]`, ≤ 200; a string `probes` that trims to `[` is inline JSON, otherwise a file path read with flag `r`; a missing file → `path_not_found` naming `probes`):
```ts
interface TranscriptProbe {
  id: string;                         // unique in the list
  pattern: string; regex?: boolean;   // case-insensitive text, or RegExp (FR-TRNS-0096 matching)
  tool?: string; role?: string;       // normalized tool name; entry role (0036) or call role (0052)
  area?: string | string[]; kind?: string;
  min?: number; max?: number;         // defaults: min 1, no max
  before?: string; after?: string;    // another probe id (one of them)
  order_scope?: "session" | "thread"; // default session
}
```
`invalid_probe: <id> <reason>` for: missing id/pattern, wrong types, duplicate id, unknown `before`/`after` id, both `before` and `after`, ordering cycle, `min` > `max`, uncompilable probe regex.

**Evaluation** (one engine): the same pass and search profile as lookup (exclude(truncated) + opaque, `instructionPaths` always searched).
- Each probe is a matcher; an entry counts once per probe, a copied entry under its owner ref.
- State per probe: count, first/last ref, threads, and the first ref per thread. That is O(probes × threads).
- **Order:**
  - `thread` scope compares first occurrences inside each thread that has both;
  - `session` scope compares the first occurrences by recorded time, ties by processing order;
  - two refs without recorded time in different threads → `not_recorded` (reason: no cross-thread order);
  - the other probe has no match → `fail`.

**Verdicts:**
- `pass`: `min` ≤ count ≤ `max` and the order holds.
- `not_recorded`: the probe's filter needs a dimension the agent does not record. Decided from the table, never from a zero count:
  - `role` is a call role with no `callRoles` row, or an entry role no known type produces;
  - `tool` together with role `tool_result` where `tool_results` is `not_recorded`.
  - A reason is attached.
- `fail` otherwise.

**Result:** `LookupResult` adds `probes: ProbeRow[{id, verdict, count, first_ref?, last_ref?, threads[], order?: ProbeOrder{scope, self_ref?, other_ref?, per_thread?: [{thread, self_ref, other_ref, holds}]}, reason?}]` and `probe_summary: {pass, fail, not_recorded}`.
- Rows are never cut by `max_matches` or any budget (0098).
- `query` and `probes` may be given together; matches and rows come from the same pass.

```json
{"total":0,"matches":[],"probes":[{"id":"skill-loaded","verdict":"pass","count":1,"first_ref":"main:12","last_ref":"main:12","threads":["main"]},{"id":"no-reread","verdict":"fail","count":2,"first_ref":"s0a1b2c3d:7","last_ref":"s0a1b2c3d:31","threads":["s0a1b2c3d"]},{"id":"plan-before-edit","verdict":"pass","count":1,"first_ref":"main:20","last_ref":"main:20","threads":["main"],"order":{"scope":"session","self_ref":"main:20","other_ref":"main:44"}},{"id":"asked-user","verdict":"not_recorded","count":0,"threads":[],"reason":"role ask_user is not recorded for this agent"}],"probe_summary":{"pass":2,"fail":1,"not_recorded":1},"warnings":[]}
```

## 7. Errors and warnings (FR-TRNS-0099, 0037; strings in `T/errors.ts`, none with internal ids)

Errors: exactly the FR-TRNS-0099 table (amended: `invalid_probe`, usage error with help, lookup). The `detail` part carries user values (detected agent, main-file path, parent thread id, the item, the field name).

| Warning code | Raised by | Fields | Message gist |
|---|---|---|---|
| `unknown_type` | S4, per (path, value) | first_ref, count, threads | value at path not in table; shown generically |
| `malformed_line` | line reader, per file | first_ref, count | lines not valid JSON (incomplete last line included) |
| `not_recorded` | row builder, per metric | threads | metric not recorded: format, or switch name |
| `unlinked_thread` | threads | threads | parent not resolved; attached under main |
| `twin_session_file` | resolve | — | read `.jsonl`, `.json` twin path echoed |
| `stale_refs` | copilot-vscode replay | first_ref, count | log truncated an array; refs may move |
| `sidecar_unreadable` | sidecars, per kind | count | kind + reason |
| `sqlite_unavailable` | sqlite | — | reason: module absent, no location, open failed, no row |
| `anomaly` | S4, per anomaly kind | first_ref, count, threads | e.g. negative tool duration |
| `budget_exceeded` | budget | — | uncut part exceeds `budget_bytes` |
| `copied_history` (FR-TRNS-0099, 0064) | copies | count, threads | n records copied from thread X, counted once |

The dedupe key is (code, path/value or kind, file). The same warning never appears twice (0037).

## 8. Security (threat summary)
- **Tampering with stores:** read-only opens; NFR-TRNS-0001 test (bytes and mtime unchanged).
- **Information disclosure:**
  - No network. URLs are recorded, never fetched (0080.AC3); a static test asserts that no `net`/`http`/`https`/`fetch` is used under `T/`.
  - Session content is emitted as data (FR-ARCH-0016 amended, FR-TRNS-0038).
  - Fixtures are synthetic (NFR-TRNS-0003).
- **Path traversal:** sidecars are read only inside the session folder; a `persistedOutputPath` outside it is reported as a pointer (0022).
- **DoS:** the caller's `regex` can backtrack badly (ReDoS); this is noted in help. Very long lines are bounded by the largest record.

## 9. Testing strategy (NFR-INT-0002, NFR-TRNS-0003, gate 90% lines + branches)

- **Fixture builders** (`tests/fixtures/transcript/`):
  - `claude.ts`, `codex.ts`, `copilot.ts`, `cursor.ts`: record factories plus `write<Agent>Session(dir, spec)` writing into `fs.mkdtempSync`;
  - `ids.ts`: deterministic UUIDs;
  - `large.ts`: Claude-shaped generator `(dir, {threads, targetBytes})`.
  - No real content.
- **AC coverage:** at least one test per acceptance criterion; the requirement id goes in the `describe`/`it` title or a comment. Engine tests use `tests/fixtures/transcript/fake-dialect.ts`.
- **Required cross-cutting tests:**
  - data-not-code: clone a table, add a known-type row → no `unknown_type` and the right role;
  - real-content scan (NFR-TRNS-0003): `tests/fixtures/**` and `T/tables/**` hold no home paths (`/Users/`, `/home/`, `C:\\Users`), no UUIDs outside the `ids.ts` pattern, no emails. When `agents/TEMP/transcript/oracle-qa/` exists locally, also no oracle session ids. Also run on `git diff` before H1 and H-final;
  - Windows path variants of path-shape rules (`path.win32`);
  - one ≥ 1 MB `full` output piped through `spawnSync` parses (stdout flush before exit);
  - append-stability (0043.AC1);
  - include-switch ref stability (0040.AC1);
  - read-only (NFR-TRNS-0001.AC1);
  - no-cost keys (0067.AC1);
  - leakage over help, warnings and errors (0038.AC2);
  - CLI/MCP identical result (0001.AC2, e2e on the built dist);
  - help lists every input + default (0003.AC3);
  - `TRANSCRIPT_PARAMS` ↔ layers consistency.
- **Perf** (D10): `vitest.perf.config.ts` + `npm run test:perf` (`pretest:perf` builds; children import `dist/`).
  - Assertion of record: extract on 18 MB and 184 MB fixtures in child processes, `process.resourceUsage().maxRSS` ratio ≤ 1.5 (NFR-TRNS-0002.AC1).
  - Supplementary checks (stricter, not in the requirement): child run with `--expose-gc`; `heapUsed` after `gc()` at end of pass minus an idle-baseline child ≤ a fixed bound (S0 sets it, default 32 MB at 184 MB), and the 184 MB delta ≤ 2× the 18 MB delta + 8 MB.
  - A negative control (a variant that retains ~10% of lines) MUST fail the supplementary check; this proves the check can fail.
  - Runs: bare reader (S0), extract (S6a, S6b), dig on a subagent area and lookup (S7), all (S9). CI step in `.github/workflows/ci-rosettify.yml` (S9).
- **Typecheck of tests:** `tsconfig.tests.json` (includes `tests/**`) + script `typecheck:tests`; part of every gate.
- **Coverage per session:** each full-gate session reports `vitest run --coverage` for its own paths (report only); the 90/90 gate binds from S9.
- **Test data per area:**
  - happy: small, medium and multi-thread sessions per agent;
  - edge: 100/1000 thresholds (0032.AC1-AC3), overlapping Codex ordinals, a Codex record without `ordinal`, a VS Code kind 2 `i`, inline Copilot subagent ranges, cut at each budget step;
  - error: every FR-TRNS-0099 code;
  - security: regex `(`, a `persistedOutputPath` outside the folder, a `curl` URL.

## 10. Dependencies and assumptions
- **Deps:** none new. `node:sqlite` (Node ≥ 22.5 [U for 22.x], verified on 24.22.1) and `node:crypto` (built in).
- **Assumptions:**
  - [A] a Claude subagent starts after its parent;
  - [A] Codex fork copies keep parent `turn_id`/`ordinal` [F codex §3];
  - [U] Cursor `composerHeaders` key location in `state.vscdb` (resolved in S8b);
  - [U] VS Code kind 2 `i` semantics (warn only).

## 11. Approved amendments (user, plan review)
1. Warning code `copied_history` (FR-TRNS-0099; FR-TRNS-0064).
2. Thread rows `failed_turns` and `api_errors` (FR-TRNS-0061; FR-TRNS-0068, 0073).
3. Turn `status` `ok | failed | aborted | canceled` (FR-TRNS-0062; FR-TRNS-0073).
4. dig default `budget_bytes` 32000 (FR-TRNS-0003, 0091).

Not a requirement change: inter-agent message sources per agent (§4.3 "messages" row) are inferred table data, validated by the oracle questions added in O1.

## 12. Files affected
- **New:**
  - `T/**` (AN §3.1; sidecars split into `T/session/sidecars/{claude,copilot}.ts`, plus `T/dialects/index.ts` registry);
  - `tests/unit/transcript/**`, `tests/fixtures/transcript/**`;
  - `tests/e2e/transcript.e2e.test.ts`, `tests/perf/**`, `vitest.perf.config.ts`, `tsconfig.tests.json`, `T/output-types.ts`, `T/engine/diag/**`, `T/engine/{aggregates,stats,diagnostics-shape}.ts`.
- **Modified:**
  - `src/rosettify/src/registry/{types.ts,index.ts}`, `src/rosettify/src/frontends/cli.ts`;
  - `src/rosettify/package.json` (scripts `test:perf`, `pretest:perf`, `typecheck:tests`; version 3.4.0), `package-lock.json` (version);
  - `tests/e2e/mcp.e2e.test.ts` (tool list);
  - `.github/workflows/ci-rosettify.yml` (perf step);
  - `.claude/skills/optimize-harness/SKILL.md`;
  - docs (PLAN S14).
