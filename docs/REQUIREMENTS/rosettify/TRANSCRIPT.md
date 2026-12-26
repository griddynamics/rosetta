# FR-TRNS — Transcript Command

Requirements for the `transcript` command: `npx rosettify transcript <subcommand>`. It reads the session logs that AI coding agents write (Claude Code, Codex, GitHub Copilot, Cursor) and returns a compact, addressable view of one session: a census of everything in it (`stats`, the first call), a summary (`extract`), entry detail (`dig`), and search (`lookup`).

The command follows the shared rosettify architecture: one registry tool with one run delegate (FR-ARCH-0001, FR-ARCH-0006), CLI and MCP frontends over the same delegate (FR-ARCH-0002), subcommand as a parameter (FR-MCP-0004), common envelope and frontend transformation (FR-ARCH-0011, FR-ARCH-0014), help enrichment (FR-ARCH-0012), input validation (FR-SHRD-0001), error handling (FR-SHRD-0004), dense JSON (FR-SHRD-0008), file-only logging (FR-ARCH-0010), no stdio in the delegate (FR-ARCH-0004, FR-ARCH-0008), no network (NFR-SEC-0001), cross-platform paths (NFR-PORT-0001). These are cited, not restated.

"Result" means the `result` field of the common envelope. "Serialized size" and "identical results" are measured on the dense-JSON serialization (FR-SHRD-0008) of that field.

Format facts cited `[claude §n]`, `[codex §n]`, `[copilot S1 §n]`, `[copilot S4 §n]`, `[copilot §0]`, `[copilot §14]`, `[cursor §n]` refer to the sections of [assets/transcript-formats.md](assets/transcript-formats.md) (local full scans, macOS, 2026-12-07); `[oracle-qa]` refers to its Corrections section, which wins where it differs from a section. A fact the reference marks unverified stays unverified here.

## Terms

| Term | Meaning |
|---|---|
| session | Everything one agent recorded for one session id: the main thread and its subagent threads. |
| thread | One agent conversation inside a session: `main` or one subagent. |
| entry | One addressable unit of a thread: a JSONL record, or a VS Code request or response part. |
| ref | Stable address of an entry: `<thread-alias>:<position>` (FR-TRNS-0040). |
| turn | One prompt in a thread and every entry up to the next prompt of that thread (FR-TRNS-0066). |
| injected input | A message the agent receives that is not a turn-starting prompt (system reminder, peer or task notification, tagged context) (FR-TRNS-0066). |
| model call | One model response, as the format records it (FR-TRNS-0068). |
| large field | A field over the word or character threshold (FR-TRNS-0032). |
| qualitative descriptor | Object that describes a value without carrying it (FR-TRNS-0033). |
| artifact | A file path, URL, query, skill, rule, MCP server or subagent that an entry touched (FR-TRNS-0080). |
| Codex store root | Folder scanned for a Codex session's other rollouts (FR-TRNS-0015). |
| sidecar | A non-JSONL file next to a transcript (FR-TRNS-0022). |

## Command Surface

### FR-TRNS-0001 transcript command

<req id="FR-TRNS-0001" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-ARCH-0002, FR-ARCH-0006, FR-MCP-0004"
     implementation="Implemented">
  <title>transcript command with stats, extract, dig and lookup</title>
  <statement>rosettify SHALL register one command named `transcript` with the subcommands `stats`, `extract`, `dig` and `lookup`, exposed on both the CLI and the MCP frontend through one run delegate. `extract` and `dig` SHALL be one engine run at different levels (FR-TRNS-0030). `lookup` SHALL search inside one session (FR-TRNS-0095). `stats` SHALL give the census of the session (FR-TRNS-0130). Any other subcommand value SHALL be rejected as a usage error. When `subcommand` is absent, the command SHALL return the transcript help content as its result.</statement>
  <rationale>User named the command, the subcommands ("extract, dig, lookup, etc.") and CLI + MCP. Inferred: v1 held exactly these three; "etc." was left for later units. Amended 2026-12-24 at the user's request ("at least one new subcommand: stats"); the wording of the amendment awaits approval. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0001.AC1" ears="event" when="MCP ListTools is called" system="the MCP frontend" shall="list one tool `transcript` whose subcommand enum is exactly stats, extract, dig, lookup"/>
    <criteria id="FR-TRNS-0001.AC2" ears="event" when="`rosettify transcript extract` and MCP CallTool transcript {subcommand: extract} carry the same inputs" system="the transcript delegate" shall="return results whose dense-JSON serializations are identical"/>
    <criteria id="FR-TRNS-0001.AC3" ears="unwanted" if="the subcommand is `summary`" system="the transcript command" shall="return a usage error with help attached"/>
  </acceptance>
  <implementationNotes>Implemented: index.ts, params.ts, schemas.ts, help-content.ts, engine/run.ts; frontends/cli.ts; registry.</implementationNotes>
</req>

### FR-TRNS-0002 Supported agents

<req id="FR-TRNS-0002" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0001"
     implementation="Implemented">
  <title>Four supported agents and their stores</title>
  <statement>Every subcommand SHALL require `agent`, one of `claude`, `codex`, `copilot`, `cursor`. In scope: `claude` = Claude Code project transcripts; `codex` = Codex rollout files; `copilot` = the Copilot CLI session-state `events.jsonl` and the VS Code `chatSessions/<id>.jsonl` (mutation log, replayed) or `<id>.json` snapshot; `cursor` = Cursor agent-transcript JSONL and Cursor SQLite (FR-TRNS-0021). Copilot JetBrains `jb` partitions and VS Code `GitHub.copilot-chat/transcripts` files SHALL be rejected with `unsupported_store`. Any other `agent` value SHALL be rejected with `unsupported_agent`. A Copilot JetBrains partition SHALL be recognised by a `partition-<n>.jsonl` file name or a first record of type `partition.created`, and a VS Code `transcripts` file by a first record of type `session.start` in a file not named `events.jsonl`.</statement>
  <rationale>User: only 4 agents; Copilot v1 stores named, `jb` and VS Code `transcripts` excluded; the VS Code `.json` snapshot is the main transcript when no `.jsonl` twin exists. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0002.AC1" ears="unwanted" if="agent is `gemini`" system="the transcript command" shall="return unsupported_agent with the four valid values in the error detail"/>
    <criteria id="FR-TRNS-0002.AC2" ears="unwanted" if="agent is copilot and path names a `~/.copilot/jb/&lt;id&gt;/partition-1.jsonl` file" system="the transcript command" shall="return unsupported_store"/>
    <criteria id="FR-TRNS-0002.AC3" ears="event" when="agent is copilot and path names a VS Code chatSessions `.json` file with no `.jsonl` twin" system="the transcript command" shall="read that file as the session transcript"/>
  </acceptance>
  <implementationNotes>Implemented: index.ts:checkInput, errors.ts, dialects/copilot-cli.ts, dialects/copilot-vscode.ts, session/resolve.ts.</implementationNotes>
</req>

### FR-TRNS-0003 Parameters and defaults

<req id="FR-TRNS-0003" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-SHRD-0001"
     implementation="Implemented">
  <title>Listed parameters are optional inputs with defaults</title>
  <statement>Every parameter in this table SHALL be an optional input of the subcommands shown, with the default shown; per-agent tables, alias maps, exclude lists and heuristic lists are data in code (FR-TRNS-0031, FR-TRNS-0036). A non-positive number where a positive one is required, or a negative `offset` or `probes_offset`, SHALL be rejected with `invalid_parameter`.

| Input | Subcommands | Default | Default source | Governed by |
|---|---|---|---|---|
| `path` (main session file), `agent` | all | required | User | FR-TRNS-0012, FR-TRNS-0002 |
| `codex_root` | all | derived from `path` | Inferred | FR-TRNS-0015 |
| `area` | dig (required), stats, extract, lookup | whole session | Inferred | FR-TRNS-0092 |
| `level` | dig | `truncated` | Inferred | FR-TRNS-0090 |
| `large_words`, `large_chars` | all | 100, 1000 | User | FR-TRNS-0032 |
| `truncate_words` | dig, lookup | 100 | User (example value) | FR-TRNS-0034, FR-TRNS-0096 |
| `exclude_add`, `exclude_remove` (field-path lists per level) | all | empty | Inferred | FR-TRNS-0031 |
| `budget_bytes` | stats | 20000 | Inferred | FR-TRNS-0130 |
| `budget_bytes` | extract | 25000 | User ("about 25 KB") | FR-TRNS-0065 |
| `budget_bytes` | dig | 28000 | User | FR-TRNS-0091 |
| `collapse_min` | extract | 2 | Inferred | FR-TRNS-0062 |
| `top_n` | stats | 15 rows per table (twice that for `threads`, `tools`, `context_sources`, `repeats`); every row that fits when `sections` is given | Inferred | FR-TRNS-0130 |
| `top_n` | extract | 20 | Inferred | FR-TRNS-0063, FR-TRNS-0071 |
| `gap_seconds` | extract | 60 | Inferred | FR-TRNS-0069 |
| `format` | stats, lookup with `what` | json | Inferred | FR-TRNS-0138 |
| `sections` | stats, extract | every section | Inferred | FR-TRNS-0130, FR-TRNS-0056 |
| `path_classes` (list of `{pattern, class, instruction}`) | extract | built-in table `generic-agent-instructions` (FR-TRNS-0075) | Inferred | FR-TRNS-0075, FR-TRNS-0087 |
| `include_sqlite`, `sqlite_path` | all | false, FR-TRNS-0021 | User (off) | FR-TRNS-0021 |
| `include_subagent_meta`, `include_tool_results`, `include_workspace_meta` | all | false | User (off) | FR-TRNS-0022 |
| `query` | lookup | required unless `probes` or `what` is given | User | FR-TRNS-0095 |
| `regex`, `kind`, `tool`, `role`, `max_matches` | lookup | false, none, none, none, 50 | Inferred | FR-TRNS-0096 |
| `what`, `width`, `last`, `since`, `until` | lookup | none, 160, none, none, none | User (`what`), Inferred | FR-TRNS-0139 |
| `also` | stats | none | Inferred | FR-TRNS-0140 |
| `context_steps` | stats | none | Inferred | FR-TRNS-0141 |
| `probes` (file path or JSON list, at most 200) | lookup | none | Inferred | FR-TRNS-0097 |
| `offset` | stats, extract, lookup | none (extract: page mode off), 0 (stats, lookup) | Inferred | FR-TRNS-0100 |
| `probes_offset` | lookup | none (rows from the first) | Inferred | FR-TRNS-0100 |
| `part` | dig | 1 | Inferred | FR-TRNS-0091 | The help payload SHALL list each input as `{name, type, subcommands, default, description}`. A help topic `schemas` (CLI `help transcript --topic schemas` or `transcript --help --topic schemas`; MCP help with topic `schemas`) SHALL return a flat `schemas` dictionary of the named input and output shapes, without defaults or field descriptions, and SHALL NOT be part of the default help. CLI flags SHALL be kebab-case (`--budget-bytes`), with the snake_case form accepted. A non-integer value for an integer input SHALL fail input validation as a usage error (FR-SHRD-0001); `invalid_parameter` SHALL apply to numbers below 1, except `max_matches`, where 0 returns the total only (FR-TRNS-0125).</statement>
  <rationale>User: "All parameters are overridable via optional args"; `path` + `agent` as the only required session inputs; 100 words, 1,000 chars, about 25 KB, truncation "for example 100 words" and defaults-off are user-given. Other defaults are Inferred, as the table states. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0003.AC1" ears="event" when="extract runs with large_words 50" system="the transcript command" shall="treat a 60-word value as large"/>
    <criteria id="FR-TRNS-0003.AC2" ears="unwanted" if="budget_bytes is 0" system="the transcript command" shall="return invalid_parameter naming budget_bytes"/>
    <criteria id="FR-TRNS-0003.AC3" ears="ubiquitous" system="the transcript help payload" shall="list every input above with its default"/>
  </acceptance>
  <implementationNotes>Implemented: help-content.ts (DERIVED_DEFAULTS: `sections` every section, `codex_root` derived from path, `sqlite_path` default Cursor state.vscdb location on macOS). `path_classes` keeps `[]` in the help payload; its description names the built-in table. params.ts (`probes_offset`, CLI `--probes-offset`).</implementationNotes>
</req>

## Session Input

### FR-TRNS-0012 Main session file input

<req id="FR-TRNS-0012" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0002"
     implementation="Implemented">
  <title>Session given as the full path of its main file</title>
  <statement>Every subcommand SHALL require `path`, the full path of the session's main transcript file, and SHALL NOT accept a session id. The session id SHALL be read from the file where a unit needs it: claude and cursor = the file stem [claude §1, cursor §1]; codex = `session_meta.session_id`, else `session_meta.id` [codex §1]; copilot CLI = `session.start.data.sessionId` [copilot S1 §2]; copilot VS Code = `sessionId` [copilot S4 §1]. Subagent threads SHALL be found from the file's location (FR-TRNS-0015). When `path` names a VS Code `<id>.json` and a `<id>.jsonl` twin exists in the same folder, the command SHALL read the `.jsonl` and add one `twin_session_file` warning naming the `.json` path [copilot S4 §1]. A `path` that does not exist SHALL return `path_not_found`; one that is not a regular file SHALL return `invalid_path`. When the id field is missing, the session id SHALL fall back to: codex = the file stem; copilot CLI = the name of the folder holding `events.jsonl`; copilot VS Code = the file stem (a `.jsonl` reads `v.sessionId` of its kind-0 record).</statement>
  <rationale>User: "make AI to give you full path to the main session file, not sessionid"; `.jsonl` wins over its `.json` twin. Inferred: no `session_id` input at all, since no case needs it once the id is read from the file and subagents are found from its location. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0012.AC1" ears="event" when="path names a Claude main `.jsonl` file whose sibling `&lt;id&gt;/subagents/` folder exists" system="the transcript command" shall="include the subagent files as threads"/>
    <criteria id="FR-TRNS-0012.AC2" ears="event" when="path names a VS Code `&lt;id&gt;.json` whose `&lt;id&gt;.jsonl` twin exists" system="the transcript command" shall="read the `.jsonl` and warn once with the `.json` path"/>
    <criteria id="FR-TRNS-0012.AC3" ears="unwanted" if="path does not exist" system="the transcript command" shall="return path_not_found"/>
    <criteria id="FR-TRNS-0012.AC4" ears="unwanted" if="path names a folder" system="the transcript command" shall="return invalid_path"/>
  </acceptance>
  <implementationNotes>Implemented: session/resolve.ts, dialects/*.ts (sessionId, twinOf), errors.ts.</implementationNotes>
</req>

### FR-TRNS-0016 File matches agent

<req id="FR-TRNS-0016" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0002, FR-TRNS-0012"
     implementation="Implemented">
  <title>Main file format checked against the agent</title>
  <statement>Before reading a session, the command SHALL check that the file at `path` has the format of `agent`, from its first record: claude = a `type` from the Claude type table (first records may be `last-prompt`, `queue-operation`, `custom-title` or `mode`) [claude §2]; codex = `type` `session_meta` [codex §1]; copilot CLI = a file named `events.jsonl` whose first record has `type` `session.start` [copilot S1 §1]; copilot VS Code = a `.jsonl` whose first line has `kind` 0, or a `.json` object with `sessionId` and `version` [copilot S4 §2]; cursor = a record with `role` user or assistant and a `message.content` list, or `type` `turn_ended` [cursor §2]. A mismatch SHALL return `agent_mismatch`, with the agent the file appears to match in the error detail when one matches. A VS Code `.json` snapshot whose first line is not a complete JSON value SHALL be checked against the whole parsed file.</statement>
  <rationale>User: `agent` stays required; the tool checks the file matches the agent and errors on mismatch. Inferred: the first-record rules, from the profiles. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0016.AC1" ears="unwanted" if="agent is claude and path names a Codex rollout" system="the transcript command" shall="return agent_mismatch with codex named in the detail"/>
    <criteria id="FR-TRNS-0016.AC2" ears="event" when="agent is codex and the first record is session_meta" system="the transcript command" shall="read the session"/>
    <criteria id="FR-TRNS-0016.AC3" ears="unwanted" if="agent is copilot and the file is a VS Code transcripts file whose first record is session.start but whose name is not events.jsonl" system="the transcript command" shall="return unsupported_store"/>
  </acceptance>
  <implementationNotes>Implemented: session/resolve.ts, dialects/*.ts:classify, tables/claude.ts:knownTypes.</implementationNotes>
</req>

### FR-TRNS-0017 Subagent file given

<req id="FR-TRNS-0017" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0012, FR-TRNS-0016"
     implementation="Implemented">
  <title>A subagent file is not accepted as the main file</title>
  <statement>When `path` names a subagent transcript, the command SHALL return `not_main_file`, with the main file's path in the error detail where it can be derived: claude = a file under a `subagents/` folder (records carry `isSidechain` true) whose main file is the `<id>.jsonl` beside that `<id>/` folder [claude §1]; cursor = a file under `<id>/subagents/` whose main file is `<id>/<id>.jsonl` [cursor §1]; codex = a rollout whose `session_meta` carries `parent_thread_id` or a `source.subagent` value, with the parent thread id in the detail [codex §1]. Copilot subagents are inline and cannot be given. A claude file outside a `subagents/` folder whose first record has `isSidechain` true, and a codex rollout with `source.subagent` but no parent id, SHALL return `not_main_file` without a main path or parent. The codex parent id SHALL also be read from `session_meta.source.subagent.thread_spawn.parent_thread_id`.</statement>
  <rationale>An explicit error keeps the caller in control of which session is read; silently resolving the parent would answer a different question than asked. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0017.AC1" ears="unwanted" if="path names a Claude `subagents/agent-x.jsonl` file" system="the transcript command" shall="return not_main_file with the main `.jsonl` path in the detail"/>
    <criteria id="FR-TRNS-0017.AC2" ears="unwanted" if="path names a Codex child rollout with parent_thread_id" system="the transcript command" shall="return not_main_file with the parent thread id in the detail"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude.ts, dialects/cursor.ts, dialects/codex.ts (mainFileOf), errors.ts.</implementationNotes>
</req>

### FR-TRNS-0015 Files of a session

<req id="FR-TRNS-0015" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0012"
     implementation="Implemented">
  <title>Which files make up one session</title>
  <statement>The command SHALL read, per agent: claude = the main file plus every `<id>/subagents/agent-*.jsonl` beside it, nested subagents included (one flat folder) [claude §1], a subagent entry that is not a regular file (a link, a folder or a dangling link) being skipped and counted in one `anomaly` warning; cursor = the main file plus every `<id>/subagents/*.jsonl` [cursor §1]; copilot = the one main file, subagents being inline [copilot S1 §1, S4 §1]; codex = the main rollout plus every rollout under the Codex store root that links to the session transitively: its `session_meta.session_id` equals the session id, or its `parent_thread_id` is a thread already in the session [codex §1]. The Codex store root SHALL be the nearest ancestor folder of the main file named `sessions` whose parent is named `.codex`; when there is none, the main file's own folder and the subfolders up to 2 levels below it (for example an eval run folder of copied rollouts), except that a folder that is the user's home folder or a filesystem root SHALL be scanned for its own files only; `codex_root` SHALL override it and SHALL be scanned at any depth. `path` and `codex_root` SHALL be resolved to absolute paths before the scan, and the main rollout SHALL also be recognized among the scanned rollouts by its real path, so one rollout is never read twice. The scan SHALL read only the first record of each rollout. A thread's continuation files (same thread id, `session_meta.history_base`) are joined in `ordinal` order and an ordinal repeated across files is read once, keyed by (thread id, ordinal) [codex §1; oracle-qa: overlapping ordinals may differ in bytes]. A Codex child with neither link is not found; the profile does not state how many exist. The result SHALL list each file read with its byte size and line count. When `path` names a codex continuation file, the command SHALL accept it, take the session id from its `session_meta`, read the thread from its earliest file, and add one `anomaly` warning naming the earliest file. The codex scan SHALL walk the store root recursively for `rollout-*.jsonl` files. When records at a repeated (thread id, ordinal) differ, the earlier file's record SHALL be kept and one `anomaly` warning per thread SHALL give the count. For a fork child of the session with `subagent_history_start_ordinal` in 1..50000, the scan SHALL read up to the line after that ordinal to confirm the copied-history boundary. A `codex_root` that is not a folder SHALL return `invalid_path`. The file list in the result is capped per FR-TRNS-0060.</statement>
  <rationale>User: Codex subagent rollouts are found by scanning the store above the main file, matching parent_thread_id or session_id on the first line. Inferred: the `.codex/sessions` ancestor rule (children and continuation files can sit in other day folders [codex §13]), the bounded own-folder fallback (2 levels; home and root folders not walked below) and the `codex_root` override. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0015.AC1" ears="event" when="a Claude session has 97 subagent files" system="extract" shall="report 98 threads and files_total count 98"/>
    <criteria id="FR-TRNS-0015.AC2" ears="event" when="a Codex main rollout under `~/.codex/sessions/2026/09/03/` has a continuation file under `2026/09/04/`" system="extract" shall="find the continuation file by scanning `~/.codex/sessions`"/>
    <criteria id="FR-TRNS-0015.AC3" ears="event" when="a Codex main rollout sits in an eval folder outside any `.codex/sessions` tree" system="extract" shall="scan that folder and its subfolders up to 2 levels below it"/>
    <criteria id="FR-TRNS-0015.AC4" ears="event" when="a Codex thread spans two files whose ordinals overlap by 7 identical records" system="extract" shall="report one thread and count the 7 records once"/>
    <criteria id="FR-TRNS-0015.AC5" ears="unwanted" if="codex_root does not exist" system="the transcript command" shall="return path_not_found naming codex_root"/>
    <criteria id="FR-TRNS-0015.AC6" ears="event" when="a Codex main rollout sits in an eval folder outside any `.codex/sessions` tree and a rollout linked to the session sits 3 levels below that folder" system="extract" shall="not find that rollout"/>
    <criteria id="FR-TRNS-0015.AC7" ears="event" when="a Codex main rollout sits directly in the user's home folder, outside any `.codex/sessions` tree, with no codex_root" system="extract" shall="scan the files of the home folder only and no subfolder"/>
    <criteria id="FR-TRNS-0015.AC8" ears="event" when="a Claude subagents folder holds a dangling symbolic link named `agent-x.jsonl`" system="extract" shall="skip it, read the other subagent files and add one anomaly warning"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude.ts, dialects/cursor.ts, dialects/codex.ts, dialects/codex-store.ts (discover, listRollouts, orderFiles, confirmBoundary), session/resolve.ts. Fallback depth `FALLBACK_DEPTH` 2 in dialects/codex-store.ts (`codexStoreOf`, `scanStore` depth); dialects/codex.ts (path.resolve, realpath match); dialects/claude.ts (lstat, non-regular entries skipped).</implementationNotes>
</req>

## Sources

### FR-TRNS-0020 JSONL only by default

<req id="FR-TRNS-0020" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     implementation="Implemented">
  <title>Transcript files are the only source on by default</title>
  <statement>By default the command SHALL read only the transcript files of FR-TRNS-0015 (JSONL, and the VS Code `.json` snapshot that FR-TRNS-0002 names a transcript). Each other source kind (Cursor SQLite, Claude subagent meta, Claude persisted tool output, workspace metadata) SHALL be off unless its own boolean is set (FR-TRNS-0021, FR-TRNS-0022).</statement>
  <rationale>User: "by default jsonl is only source on. everything else is off by default"; "anything additional to jsonl ... control via params". One boolean per source kind keeps each controllable.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0020.AC1" ears="event" when="extract runs with no include switch" system="the transcript command" shall="read no SQLite database and no sidecar file"/>
  </acceptance>
  <implementationNotes>Implemented: params.ts (switch defaults), dialects/claude.ts, dialects/copilot-cli.ts, dialects/copilot-vscode.ts, session/sqlite.ts, engine/dig-emit.ts.</implementationNotes>
</req>

### FR-TRNS-0021 Cursor SQLite source

<req id="FR-TRNS-0021" type="FR" level="Subsystem" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0020, FR-TRNS-0070"
     implementation="Implemented">
  <title>Cursor SQLite read when include_sqlite is set</title>
  <statement>When `include_sqlite` is true and agent is cursor, the command SHALL open the Cursor `state.vscdb` read-only through the built-in `node:sqlite` module, loaded only on this path, and add session-level values: model (`composerData.modelConfig.modelName`), context use (`composerHeaders.contextUsagePercent`), created and last-updated times, and tool-result counts and errors (`toolFormerData`) [cursor §5-7, §14]. SQLite values SHALL NOT be attached to JSONL entries until a reliable line-to-bubble key is found and the user approves it [cursor §3]. Tokens SHALL stay not recorded (`tokenCount` was zero in all 9,744 sampled bubbles [cursor §5]). The default location SHALL be `~/Library/Application Support/Cursor/User/globalStorage/state.vscdb` on macOS; Linux and Windows have no verified default and need `sqlite_path`, which overrides the location on every OS. The command SHALL add one `sqlite_unavailable` warning with the reason, report the SQLite values not recorded, and return the JSONL result when: `node:sqlite` is absent or needs a runtime flag; no location is known; the database cannot be opened; or it holds no row for the session (21 of 337 ids had none [cursor §12]). Loading the module SHALL NOT write to stdout, and a runtime warning it raises SHALL go to the log, not to stderr. For other agents the switch SHALL have no effect. The database SHALL be opened read-only: plain read-only when its header is not in WAL mode or when both `-wal` and `-shm` exist; as `file:...?immutable=1` read-only when it is in WAL mode and neither exists; not at all when exactly one exists, adding `sqlite_unavailable` with that reason. Values SHALL be returned as `session.sqlite {model, context_pct, created, updated, tool_results, tool_errors}`, read from `composerHeaders` by `composerId`, from `cursorDiskKV` key `composerData:<id>`, and from bubble keys `bubbleId:<id>:*` (a non-empty `toolFormerData.result` counts as a result; status `error` or a non-empty `error` as an error).</statement>
  <rationale>User: Cursor reads SQLite read-only via lazily loaded `node:sqlite`; unavailable with reason; no engines bump; session-level values now, per-entry linking only with a reliable key and user approval. Inferred: the macOS default (a 3.2 GB file exists at that path, matching [cursor §1]); flag-gated treated as absent (rosettify allows node 22.0, where the module is flag-gated, a Node fact not verified here). Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0021.AC1" ears="optional" where="include_sqlite is true and the database holds the session's composer row" system="extract" shall="report the session model and context-use percent"/>
    <criteria id="FR-TRNS-0021.AC2" ears="unwanted" if="the runtime lacks node:sqlite" system="the transcript command" shall="return the JSONL result with one sqlite_unavailable warning and model reported not recorded"/>
    <criteria id="FR-TRNS-0021.AC3" ears="ubiquitous" system="the transcript command" shall="open the database in read-only mode"/>
    <criteria id="FR-TRNS-0021.AC4" ears="event" when="include_sqlite is false" system="the transcript command" shall="not load node:sqlite"/>
    <criteria id="FR-TRNS-0021.AC5" ears="event" when="include_sqlite is true on Linux and sqlite_path is absent" system="the transcript command" shall="warn sqlite_unavailable with reason no database location"/>
  </acceptance>
  <implementationNotes>Implemented: engine/overview.ts (session.models and the main-thread row `models` take the SQLite model when the JSONL gave none; session.sqlite.model stays).</implementationNotes>
</req>

### FR-TRNS-0022 Sidecar sources

<req id="FR-TRNS-0022" type="FR" level="Subsystem" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0020"
     implementation="Implemented">
  <title>Sidecar files read when their switch is set</title>
  <statement>Each sidecar kind SHALL be read only when its boolean is true: `include_subagent_meta` = claude `<id>/subagents/agent-*.meta.json` (agent type, description, spawn depth, finished, parent `toolUseId`; its `model` is an alias such as `opus` and SHALL NOT replace `message.model` [claude §1; oracle-qa]); `include_tool_results` = claude files under the session's own `<id>/tool-results/` folder [claude §1]; `include_workspace_meta` = copilot CLI `workspace.yaml` (name, summary, client, git root) [copilot S1 §1] and VS Code `<hash>/workspace.json` (workspace folder) [copilot S4 §1]. A persisted tool output SHALL be added next to the recorded preview as its own field (the recorded fields stay) and SHALL follow the level rules. A `persistedOutputPath` outside the session's `tool-results/` folder (for example async output under a temp folder [claude §1]) SHALL be reported as a pointer and not read. A missing or unreadable sidecar SHALL add one warning per kind and SHALL NOT fail the call. A persisted tool output SHALL appear only on dig entries, as `persisted_output {path, read, text}`, with text under the level rules, and SHALL be read only when its real path lies under `<main folder>/<session id>/tool-results`; a pointer elsewhere SHALL give `{path, read: false}`, and a file over 4 MiB SHALL be described, not read, with one `anomaly` warning. A missing or invalid sidecar SHALL add one `sidecar_unreadable` warning per kind, with `count`. Workspace values SHALL be returned as `session.workspace {name, summary, client, git_root, workspace_folder}`.</statement>
  <rationale>Which sidecars are in scope is inferred (intent D); off by default is user-given and lives in FR-TRNS-0020. Switch names, grouping of the two workspace files as one kind, and reading only inside the session folder are Inferred. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0022.AC1" ears="optional" where="include_subagent_meta is true" system="extract" shall="report each Claude subagent thread's agent type from its meta.json"/>
    <criteria id="FR-TRNS-0022.AC2" ears="optional" where="include_tool_results is true" system="dig at level full" shall="return the persisted output as an added field next to the 2 KB preview"/>
    <criteria id="FR-TRNS-0022.AC3" ears="event" when="a persistedOutputPath points under /private/tmp" system="the transcript command" shall="report the path and not read the file"/>
    <criteria id="FR-TRNS-0022.AC4" ears="unwanted" if="a meta.json is not valid JSON" system="the transcript command" shall="add one warning and return the rest of the result"/>
  </acceptance>
  <implementationNotes>Implemented: engine/thread-data.ts, engine/analyzer.ts, engine/overview.ts, output-types.ts, schemas.ts (thread row `subagent_meta {description, spawn_depth, finished, request_shape, tool_use_id}` under include_subagent_meta; `role` still from agentType). Field names are an implementation choice, not fixed by the statement.</implementationNotes>
</req>

### FR-TRNS-0023 What the default run lacks

<req id="FR-TRNS-0023" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0020, FR-TRNS-0050, FR-TRNS-0070"
     implementation="Implemented">
  <title>JSONL-only losses and fallbacks per agent</title>
  <statement>With all switches off, the command SHALL use these fallbacks and report the listed data not recorded, naming the switch that supplies it:

| Agent | Fallback used | Reported not recorded |
|---|---|---|
| claude | Subagent to parent call: the parent `Agent` tool result `toolUseResult.agentId`, matched to the subagent records' `agentId` (= file name) [claude §1]; agent type from the parent `Agent` input `subagent_type` | spawn depth, `finished`, request shape; full persisted tool output (the JSONL preview and `persistedOutputPath` are still shown) |
| codex | none needed | nothing |
| copilot CLI | cwd, repository, branch from `session.start.data.context` [copilot S1 §1] | session name, summary, client name |
| copilot VS Code | none | workspace folder |
| cursor | subagent link by folder nesting [cursor §1]; session start from `<timestamp>` tags in user text, minute resolution, local offset [cursor §6] | model, per-entry timestamps, durations, context use, tool results and per-call failures, tokens [cursor §5-7, §14] | A cursor session start taken from `<timestamp>` tags SHALL be reported as `session.start` with `start_offset` and `approx: true`.</statement>
  <rationale>Makes the cost of the default explicit so a consumer knows when to rerun with a switch. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0023.AC1" ears="event" when="a Claude subagent's parent Agent tool result carries its agentId and include_subagent_meta is false" system="extract" shall="link the thread to that spawn ref"/>
    <criteria id="FR-TRNS-0023.AC2" ears="event" when="agent is cursor and include_sqlite is false" system="extract" shall="report model not recorded with a reason naming include_sqlite"/>
    <criteria id="FR-TRNS-0023.AC3" ears="event" when="agent is copilot, store is VS Code, and include_workspace_meta is false" system="extract" shall="report the workspace folder not recorded"/>
  </acceptance>
  <implementationNotes>Implemented: extract.ts (SWITCH_ONLY_METRICS: spawn_depth, finished, request_shape, persisted_output, tool_results; ROW_METRICS: tool_durations), tables/cursor.ts (tool_results and per_call_failures name include_sqlite; `partialNotRecorded` reports per-entry timestamps), engine/stats.ts, engine/overview.ts (SQLite tool_results), dialects/copilot-cli-facts.ts and engine/analyzer.ts (session `repository` and `branch` of Copilot CLI). Cursor `timestamps` stays recorded (prompt-level `<timestamp>` tags); the per-entry loss is a `timestamps(per entry)` not_recorded warning.</implementationNotes>
</req>

## Engine

### FR-TRNS-0030 Three levels, one engine

<req id="FR-TRNS-0030" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0039"
     implementation="Implemented">
  <title>overview, truncated and full levels of one engine</title>
  <statement>One engine SHALL serve a session at three levels: `overview`, `truncated`, `full`. `extract` SHALL run at `overview`; `dig` SHALL run at `truncated` or `full`. Counts, aggregates and turn call items SHALL come from the analysis of raw records (FR-TRNS-0039); the level SHALL govern only the values emitted: at `overview` the values extract emits, at `truncated` and `full` the dig output. At `overview`, the values extract renders through the level rules SHALL be turn prompts and spawn `args`.</statement>
  <rationale>User: "extract and dig is the same code, it just works at three levels ... We just make AI to do first extract with predefined level." Inferred: the predefined level is fixed at overview, since dig covers the other two. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0030.AC1" ears="event" when="dig at level truncated renders an entry that extract summarised" system="the engine" shall="give the entry the same ref and type in both outputs"/>
    <criteria id="FR-TRNS-0030.AC2" ears="unwanted" if="dig is called with level overview" system="dig" shall="return invalid_level listing truncated and full"/>
  </acceptance>
  <implementationNotes>Implemented: engine/run.ts, dig.ts, extract.ts, engine/render.ts, engine/prompt-bound.ts, engine/overview-agg.ts, errors.ts.</implementationNotes>
</req>

### FR-TRNS-0039 Analysis before rendering

<req id="FR-TRNS-0039" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     implementation="Implemented">
  <title>Analysis reads raw records; only rendering depends on level</title>
  <statement>Enrichment, artifact detection, call pairing, failure detection, turn and thread assignment, deduplication and every count or aggregate SHALL be computed from the raw record, before and independent of the level. The exclude list (FR-TRNS-0031) and large-field handling (FR-TRNS-0034) SHALL apply only to values emitted. A record of a type with no enrichment SHALL still be emitted under those two rules.</statement>
  <rationale>Shell parsing, pairing and aggregates need the full values; a long Bash command (8.2% of Cursor Shell commands exceed 100 words [cursor §10]) would otherwise reach the heuristics as a descriptor.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0039.AC1" ears="event" when="a 300-word Bash heredoc writes `out.txt`" system="extract" shall="report the write of out.txt although the command is shown as a descriptor"/>
    <criteria id="FR-TRNS-0039.AC2" ears="event" when="dig at truncated renders a record of a type absent from the agent's table" system="dig" shall="return its fields after the exclude and large-field rules and one unknown_type warning"/>
    <criteria id="FR-TRNS-0039.AC3" ears="event" when="an excluded field carries the call id used for pairing" system="the engine" shall="still pair the call and its result"/>
  </acceptance>
  <implementationNotes>Implemented: engine/run.ts, engine/analyzer.ts, engine/dig-index.ts, engine/type-check.ts, engine/render.ts, heuristics/shell.ts.</implementationNotes>
</req>

### FR-TRNS-0031 Per-level exclude lists

<req id="FR-TRNS-0031" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0003"
     implementation="Implemented">
  <title>Fields excluded per level</title>
  <statement>For each agent and level the engine SHALL hold a list of field paths to exclude, kept as data in code. An excluded field SHALL be left out of the emitted entry, and its omission SHALL be stated once per entry type (path and count), not per entry. `exclude_add` and `exclude_remove` SHALL change the list for one call. Paths in `exclude_add` and `exclude_remove` SHALL accept a leading `record.` or `.` and SHALL read an index `[n]` as `[]`. dig SHALL report omissions once per call as `omitted: [{type, path, count}]`.</statement>
  <rationale>User: "a list of fields to EXCLUDE at each level"; lists are data in code that the test loop may tune without re-approval. Inferred: the once-per-type omission note. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0031.AC1" ears="event" when="dig at truncated renders Claude assistant records and the list excludes `message.content[].signature`" system="the engine" shall="omit the field and state the omitted path once"/>
    <criteria id="FR-TRNS-0031.AC2" ears="event" when="exclude_remove names an excluded path" system="the engine" shall="emit that field for this call"/>
  </acceptance>
  <implementationNotes>Implemented: tables/*.ts (exclude), engine/render.ts, engine/dig-emit.ts.</implementationNotes>
  <notes>List contents are not governed here. Intended: the `full` list holds no field except cost-like or opaque values; each change by the test loop is listed in its final report.</notes>
</req>

### FR-TRNS-0032 Large-field thresholds

<req id="FR-TRNS-0032" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0003"
     implementation="Implemented">
  <title>What counts as a large field</title>
  <statement>A field SHALL be large when its value has more than `large_words` words (default 100) or more than `large_chars` characters (default 1000). For a string the count is over the string. An array or object SHALL be measured after its children are rendered at the current level: over the dense-JSON serialization of the rendered children, words counted over the strings they hold, so a large child does not make its container large by itself. Detection SHALL apply at every depth of every record, known type or not; a string holding JSON SHALL be measured as one string. The record itself SHALL never be replaced by a descriptor or cut. When a container is measured, a child already replaced by a descriptor or truncation marker SHALL count as an empty string.</statement>
  <rationale>User: "large fields with >100 words ... dynamically"; 100 words or 1,000 chars. Inferred: applying the thresholds to arrays and objects, because bulk often sits in many small strings (Claude `structuredPatch`/`bashEditDiff` lines, VS Code `toolCallResults` trees, Codex `replacement_history`) [claude §10, copilot S4 §7, codex §2]. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0032.AC1" ears="event" when="a value has 101 words and 600 characters" system="the engine" shall="treat it as large"/>
    <criteria id="FR-TRNS-0032.AC2" ears="event" when="a value has 40 words and 1001 characters" system="the engine" shall="treat it as large"/>
    <criteria id="FR-TRNS-0032.AC3" ears="event" when="a value has 100 words and 1000 characters" system="the engine" shall="not treat it as large"/>
    <criteria id="FR-TRNS-0032.AC4" ears="event" when="an array holds 300 strings of 3 words each" system="the engine" shall="treat the array as large"/>
    <criteria id="FR-TRNS-0032.AC5" ears="event" when="at overview an object holds one 2,000-word string and three small fields" system="the engine" shall="replace the string by its descriptor and keep the object and the three fields"/>
  </acceptance>
  <implementationNotes>Implemented: engine/measure.ts, engine/render.ts.</implementationNotes>
</req>

### FR-TRNS-0033 Qualitative descriptor

<req id="FR-TRNS-0033" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0032"
     implementation="Implemented">
  <title>Fields of a qualitative descriptor</title>
  <statement>A qualitative descriptor SHALL carry: `kind` (text, json, diff, base64, binary), `words`, `chars`, `lines`, `items` for an array or object, and the `ref` of the entry holding the value. `diff` SHALL be a value whose lines start with a unified-diff or patch header; `json` an array, object or a string that parses as one; `base64` and `binary` per FR-TRNS-0035; any other value `text`. A descriptor SHALL be emitted as `{"$descriptor": {kind, words, chars, lines, items?, ref}}`. `diff` SHALL mean a line starting `--- `, `+++ `, `@@`, `diff --git` or `*** Begin Patch`; a string SHALL be `json` only when it starts with `{` or `[` and parses; kinds SHALL be tested in the order base64, binary, diff, json, text.</statement>
  <rationale>Size and nature without the content (user: "qualitative information for large ... fields and pointers/refs"). Kind set kept to what an AI acts on; diff serves edits. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0033.AC1" ears="event" when="a large value starts with `--- a/` and `+++ b/` lines" system="the engine" shall="describe it with kind diff and its word, char and line counts"/>
    <criteria id="FR-TRNS-0033.AC2" ears="event" when="a large value is an array of 300 items" system="the engine" shall="describe it with kind json and items 300"/>
  </acceptance>
  <implementationNotes>Implemented: engine/measure.ts:detectKind, engine/render.ts:descriptorOf, schemas.ts.</implementationNotes>
</req>

### FR-TRNS-0034 Large fields per level

<req id="FR-TRNS-0034" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0032, FR-TRNS-0033"
     implementation="Implemented">
  <title>How a large field renders at each level</title>
  <statement>A large field SHALL render as: at `overview`, its qualitative descriptor; at `truncated`, its first `truncate_words` words (default 100) but at most `large_chars` characters, whichever ends first, followed by the counts left out (for an array or object that is still large after its children are rendered, its largest children replaced by their descriptors, largest first, until it is no longer large; item order and count kept); at `full`, the whole value unchanged. Fields that are not large SHALL render unchanged at every level. A truncated string SHALL be emitted as `{"$truncated": {head, words_left, chars_left}}`. A container still large at `truncated` SHALL replace its children by descriptors, largest rendered child first, ties going to later items.</statement>
  <rationale>User: qualitative info for large fields; dig "truncated (for example 100 words) or full entries (no truncation)". Inferred: the character cap for few-word values, the left-out counts, and item-wise truncation of arrays and objects. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0034.AC1" ears="event" when="dig at truncated renders a 1,062-word tool result whose first 100 words hold 600 characters" system="the engine" shall="return its first 100 words and state 962 words left out"/>
    <criteria id="FR-TRNS-0034.AC2" ears="event" when="dig at full renders the same tool result" system="the engine" shall="return all 1,062 words"/>
    <criteria id="FR-TRNS-0034.AC3" ears="event" when="dig at truncated renders a 40-word, 5,000-character minified JSON string" system="the engine" shall="return at most its first 1000 characters and the counts left out"/>
    <criteria id="FR-TRNS-0034.AC4" ears="event" when="extract meets the same tool result" system="the engine" shall="use only its descriptor"/>
  </acceptance>
  <implementationNotes>Implemented: engine/render.ts.</implementationNotes>
</req>

### FR-TRNS-0035 Opaque values

<req id="FR-TRNS-0035" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="FR-TRNS-0033"
     implementation="Implemented">
  <title>Base64 and binary values stay qualitative</title>
  <statement>A base64 or binary-looking string SHALL render as its qualitative descriptor at every level, `full` included. Base64-looking = a `data:` URL, or at least 256 characters drawn only from `A-Z a-z 0-9 + / = - _` with no whitespace; binary-looking = holds a NUL or other C0 control character other than tab, newline and carriage return. Field paths the agent's table lists as opaque (for example Codex `encrypted_content`, Claude `signature`) SHALL be opaque whatever their content; whether those values also meet the base64 rule is not verified.</statement>
  <rationale>User: base64 or binary-looking strings are qualitative at every level. Inferred: the detection rule; 256 characters keeps hex hashes (at most 128) and paths (which hold `.`) out. Such values are a large share of bytes: Codex image data URLs 40% of the store [codex §11]; Claude signatures 60.6 MB [claude §11].</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0035.AC1" ears="event" when="dig at full meets a Codex `image_url` data URL" system="the engine" shall="return a descriptor with kind base64 and its char count"/>
    <criteria id="FR-TRNS-0035.AC2" ears="event" when="dig at full meets a 64-character hex hash" system="the engine" shall="return the hash unchanged"/>
    <criteria id="FR-TRNS-0035.AC3" ears="event" when="dig at full meets a Codex `reasoning.encrypted_content` value" system="the engine" shall="return a descriptor, not the value"/>
  </acceptance>
  <implementationNotes>Implemented: engine/measure.ts, engine/render.ts, tables/*.ts (opaquePaths).</implementationNotes>
</req>

### FR-TRNS-0036 Known-type enrichment

<req id="FR-TRNS-0036" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     implementation="Implemented">
  <title>Known record types enriched from per-agent tables</title>
  <statement>For each agent the engine SHALL hold, as data in code, a table of known types keyed by discriminator paths (the record type and listed subtype paths, for example Codex `item_completed.item.type`, Claude `attachment.type`, VS Code response-part `kind`), and an alias map of tool names. A known type SHALL be enriched with: role (prompt, injected input, model call, tool call, tool result, inter-agent message, hook, compaction, spawn, metadata), call and result pairing, normalized tool name, and artifacts (FR-TRNS-0080). Tool names SHALL be normalized per the alias map (Cursor `ReadFile`→`Read`, `rg`→`Grep` [cursor §7; oracle-qa]) and where the format splits namespace and name (Codex `collaboration.spawn_agent`, `mcp__<server>__<tool>` vs `<tool>` with an MCP namespace) [codex §7; oracle-qa]. Enrichment SHALL add fields and SHALL NOT remove recorded fields. Entry roles SHALL be the tokens `prompt, injected, model_call, tool_call, tool_result, message, hook, compaction, spawn, metadata`. An MCP tool SHALL be normalized to `mcp__<server>__<tool>`; other namespaces SHALL NOT be part of the name. dig SHALL put enrichment beside `record` as `role`, `pair` (partner ref in the same thread), `tool` and `artifacts`.</statement>
  <rationale>User: "it ENRICHES knowingly (hardcoded types)"; tables are data in code, tunable by the test loop. Inferred: discriminator paths below the record type, because most drift happens there [codex §12], and the role list. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0036.AC1" ears="event" when="dig renders a Codex `function_call` and its `function_call_output` with the same call_id" system="the engine" shall="mark each with the other's ref"/>
    <criteria id="FR-TRNS-0036.AC2" ears="event" when="a Cursor session calls `ReadFile`" system="extract" shall="count the call under Read"/>
  </acceptance>
  <implementationNotes>Implemented: tables/*.ts, dialects/*-content.ts:toolOf, dialects/copilot-shared.ts, engine/dig-index.ts, engine/dig-emit.ts.</implementationNotes>
</req>

### FR-TRNS-0037 Problems reported once

<req id="FR-TRNS-0037" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0036"
     implementation="Implemented">
  <title>Unknown types and bad lines reported once each</title>
  <statement>Every result SHALL carry a `warnings` list of objects `{code, message, first_ref, count, threads}` (fields that do not apply are omitted). A value at any declared discriminator path (FR-TRNS-0036) that the table does not list SHALL produce one `unknown_type` warning per path and value, with first ref and count. A line that is not valid JSON SHALL produce one `malformed_line` warning per file with the first line and count; an incomplete last line SHALL be skipped and counted there. A line longer than 64 MB (67,108,864 bytes) SHALL NOT be held in memory: it SHALL be skipped and reported as `malformed_line` with a message naming its line number, its byte length and the limit, and the lines after it SHALL be read. The same warning SHALL NOT appear twice in one result. A warning MAY carry `all_threads: true` instead of a `threads` list. For `malformed_line`, `first_ref` SHALL be the bare line number in its file.</statement>
  <rationale>User: "must be explicitly writing if something goes wrong ... messages should not be repeated, usually there will be some kind of type field". Inferred: the object shape, first ref and count, subtype paths. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0037.AC1" ears="event" when="a Codex session holds 2 records of an unlisted top-level type" system="extract" shall="return one unknown_type warning with count 2 and the first ref"/>
    <criteria id="FR-TRNS-0037.AC2" ears="event" when="a Codex session holds 5 `item_completed` items of an unlisted item type" system="extract" shall="return one unknown_type warning for that item type with count 5"/>
    <criteria id="FR-TRNS-0037.AC3" ears="unwanted" if="a file's last line is cut mid-record while the agent writes" system="the engine" shall="skip that line and report it once"/>
    <criteria id="FR-TRNS-0037.AC4" ears="unwanted" if="a file holds a 70 MB line between two valid lines" system="the engine" shall="skip that line, add a malformed_line warning naming its byte length and read the following line"/>
  </acceptance>
  <implementationNotes>Implemented: engine/analyzer.ts (checkTypes runs on every record before the copy and search-profile returns, so copied records count and lookup emits `unknown_type`). session/line-reader.ts (`MAX_LINE_BYTES`), session/jsonl.ts, dialects/copilot-vscode-replay.ts and errors.ts (`oversizeLineMessage`) for the line limit.</implementationNotes>
</req>

### FR-TRNS-0038 Session content passed as data

<req id="FR-TRNS-0038" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="FR-ARCH-0016"
     implementation="Implemented">
  <title>Session text not altered; command text free of internal ids</title>
  <statement>Values read from session files and other user files SHALL be emitted as recorded, subject only to the level rules; the command SHALL NOT remove ids, ticket keys or paths that appear inside them. Text the command itself writes (descriptions, warnings, reasons, hints, help, error details other than echoed user values) SHALL follow FR-ARCH-0016.</statement>
  <rationale>User: content read from the user's own files is data, not a leak; rosettify's own strings stay clean. FR-ARCH-0016 needs the matching amendment.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0038.AC1" ears="event" when="a tool result in the session contains the text FR-ARCH-0016" system="dig at full" shall="return that text unchanged"/>
    <criteria id="FR-TRNS-0038.AC2" ears="ubiquitous" system="every warning message and hint the command writes" shall="contain no requirement or ticket id of its own"/>
  </acceptance>
  <implementationNotes>Implemented: errors.ts, help-content.ts, engine/render.ts.</implementationNotes>
</req>

## Entry Refs and Threads

### FR-TRNS-0040 Ref grammar

<req id="FR-TRNS-0040" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="FR-TRNS-0041, FR-TRNS-0042"
     implementation="Implemented">
  <title>Every entry addressable by a physical ref</title>
  <statement>Every entry SHALL have a ref `<thread-alias>:<position>`. A position SHALL be unique within its thread across all of the thread's files, SHALL follow the entry's physical order in the thread, SHALL contain no `:`, `,`, `-` or whitespace, and SHALL be derived from the entry's place in its file or replayed session, never from a counter assigned after filtering, exclusion or deduplication. Refs and aliases SHALL be identical at every level and under every include switch.</statement>
  <rationale>User: "uniquely identifiable entries"; dig takes "ranges of entries". Physical positions let a reader open the raw file at the same place.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0040.AC1" ears="event" when="extract runs with every include switch off and again with all on" system="the engine" shall="give every entry the same ref in both runs"/>
    <criteria id="FR-TRNS-0040.AC2" ears="event" when="a Claude main file's line 140 is a tool result" system="the engine" shall="give it ref main:140"/>
  </acceptance>
  <implementationNotes>Implemented: engine/positions.ts, session/jsonl.ts, dialects/codex.ts, dialects/copilot-vscode.ts.</implementationNotes>
</req>

### FR-TRNS-0041 Thread aliases

<req id="FR-TRNS-0041" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="FR-TRNS-0050"
     implementation="Implemented">
  <title>Deterministic thread aliases</title>
  <statement>The main thread SHALL be `main`. A subagent thread SHALL be `s` followed by the first 8 hex characters of the SHA-256 of its native thread id; when two threads of a session share those 8, each of them SHALL use 16, and the full hash if 16 still collide. Each thread row SHALL also carry the native id and its start time, which give the spawn order.</statement>
  <rationale>One rule for every agent, stable while files appear and under every switch, with no timestamp sort (Claude timestamps step backward and fork copies may keep old times [oracle-qa, claude §1]). Hashing avoids relying on id forms: Codex ids share time prefixes and VS Code call ids may end in a fixed form [codex §13, copilot §0].</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0041.AC1" ears="event" when="a new subagent file whose hash prefix matches no existing alias appears between two extract runs" system="the engine" shall="keep every earlier alias unchanged"/>
    <criteria id="FR-TRNS-0041.AC2" ears="ubiquitous" system="every subagent alias" shall="equal s plus the first 8 hex characters of the SHA-256 of the native id unless a collision lengthened it"/>
  </acceptance>
  <implementationNotes>Implemented: engine/threads.ts, engine/analyzer.ts, engine/overview.ts.</implementationNotes>
</req>

### FR-TRNS-0042 Position per agent

<req id="FR-TRNS-0042" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0041"
     implementation="Implemented">
  <title>How the position is defined per agent</title>
  <statement>Position SHALL be: claude, cursor and copilot CLI = 1-based line number in the thread's file (copilot CLI subagents share the session file, so their positions are lines of that file) [claude §3/4, cursor §3, copilot S1 §3]; codex = the record's `ordinal`, which continues across continuation files [codex §3], and for a record without `ordinal` = `f<k>l<n>`, where k is the 1-based index of its file among the thread's files ordered by first ordinal (by `session_meta` timestamp, then file name, when any file of the thread lacks both an ordinal and a history base) and n its line in that file [codex §2, §12: ordinal absent in 3 files and on 28 messages and some meta records]; copilot VS Code = `<request index>` for request-level fields and `<request index>.<response part index>` for a part of the replayed session, both 0-based [copilot S4 §3]. When a codex file's first record has no `ordinal`, its sort key SHALL be `session_meta.history_base.end_ordinal_exclusive`.</statement>
  <rationale>Codex ordinals start at 0 and continuation files start mid-sequence [codex §1, §2]; a file-and-line form cannot collide with an ordinal or with a record of another file. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0042.AC1" ears="event" when="a Codex continuation file's first record has no ordinal" system="the engine" shall="give it position f2l1"/>
    <criteria id="FR-TRNS-0042.AC2" ears="event" when="a Codex record without ordinal precedes ordinal 0 on line 1" system="the engine" shall="give it position f1l1 and order it before ordinal 0"/>
    <criteria id="FR-TRNS-0042.AC3" ears="event" when="a VS Code session's third request has a tool part at index 5" system="the engine" shall="give that part position 2.5"/>
    <criteria id="FR-TRNS-0042.AC4" ears="event" when="a Copilot CLI subagent's tool call is on line 57 of events.jsonl" system="the engine" shall="give it a ref with position 57 and that subagent's alias"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/codex.ts, dialects/codex-store.ts:orderFiles, dialects/copilot-vscode.ts, dialects/copilot-cli.ts.</implementationNotes>
</req>

### FR-TRNS-0043 Ref stability while a file grows

<req id="FR-TRNS-0043" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0042"
     implementation="Implemented">
  <title>Refs stay valid as a live session grows</title>
  <statement>When records are only appended to a session's files between two calls, every ref from the first call SHALL address the same entry in the second. Exception: for copilot VS Code, a replayed request or part MAY move when the mutation log truncates an array (kind 2 with `i`) [copilot S4 §2]; the command SHALL then add one `stale_refs` warning. dig SHALL fix each file's byte length when the call starts and SHALL NOT read lines appended during the call. `stale_refs` SHALL appear once, with `count` = the number of kind-2 lines carrying `i`. A mutation of the copilot VS Code log that does not fit the replayed session, among them one whose path names `__proto__`, `constructor` or `prototype`, SHALL be skipped and counted in one `anomaly` warning.</statement>
  <rationale>A consumer extracts first and digs later while the agent still writes. VS Code replay is not append-only and its truncation semantics are unverified [copilot S4 Open questions]. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0043.AC1" ears="event" when="200 lines are appended to a Claude main file between extract and dig" system="dig" shall="return for main:140 the same record extract described"/>
    <criteria id="FR-TRNS-0043.AC2" ears="event" when="a VS Code mutation log holds a kind 2 line with `i`" system="the engine" shall="add one stale_refs warning"/>
    <criteria id="FR-TRNS-0043.AC3" ears="unwanted" if="a VS Code mutation line names the path key `__proto__`" system="the engine" shall="skip it, leave the replayed session unchanged and add one anomaly warning counting it"/>
  </acceptance>
  <implementationNotes>Implemented: engine/dig-index.ts, engine/dig-emit.ts, dialects/copilot-vscode-replay.ts. `isPath` rejects the keys `__proto__`, `constructor` and `prototype`.</implementationNotes>
</req>

### FR-TRNS-0050 Thread tree

<req id="FR-TRNS-0050" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0015"
     implementation="Implemented">
  <title>Subagent threads linked to their spawning call</title>
  <statement>Each subagent thread SHALL carry its parent alias and the ref of the spawning call, linked by: claude = parent `Agent` tool result `toolUseResult.agentId`, or `meta.toolUseId` with `include_subagent_meta`; the parent is the main file or another subagent file [claude §1]; codex = `session_meta.parent_thread_id`, then the spawn output `agent_id` [codex §1]; copilot CLI = inline top-level `agentId`, equal to the `task` call's `toolCallId` [copilot S1 §7; oracle-qa]; copilot VS Code = inline `subAgentInvocationId` = the parent part's `toolCallId` [copilot S4 §7]; cursor = folder nesting under the parent; the JSONL does not record which spawn call (`Task`, `Subagent`, or `CallDynamicTool` with toolName `Task`) made which file [cursor §7; oracle-qa], so the thread row SHALL omit `spawn_ref`. A thread whose parent cannot be resolved SHALL be attached under `main` with no `spawn_ref` and one `unlinked_thread` warning listing such threads. For codex, the parent SHALL also be read from `session_meta.source.subagent.thread_spawn.parent_thread_id`, and the spawn link from the child id a `SubAgentActivity` item announces for the spawn call.</statement>
  <rationale>Phases are not hard-coded; the consumer derives them from this spawn structure. 125 of 194 Codex child files carry `parent_thread_id` [codex §1], so unresolved parents occur. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0050.AC1" ears="event" when="a Claude subagent was spawned by another subagent" system="extract" shall="report that subagent's alias as parent"/>
    <criteria id="FR-TRNS-0050.AC2" ears="unwanted" if="a Codex guardian child has no parent_thread_id" system="extract" shall="attach it under main with parent ref null and warn once"/>
    <criteria id="FR-TRNS-0050.AC3" ears="event" when="a VS Code part carries subAgentInvocationId" system="the engine" shall="assign the part to the subagent thread spawned by that toolCallId"/>
  </acceptance>
  <implementationNotes>Implemented: engine/analyzer.ts, dialects/claude-facts.ts, dialects/codex-store.ts, dialects/codex-calls.ts, dialects/copilot-cli.ts, dialects/copilot-vscode.ts, dialects/cursor.ts.</implementationNotes>
</req>

### FR-TRNS-0051 Copied history counted once

<req id="FR-TRNS-0051" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0050"
     implementation="Implemented">
  <title>History copied between threads counted once</title>
  <statement>Records copied from one thread into another within a session SHALL count once in every aggregate, owned by `main` if it holds them, else by the holding thread with the earliest start, ties broken by native id, and SHALL stay addressable by their own refs marked `copied` with the owning ref. Keys: claude = `uuid` shared between subagent files (fork agents) [claude §1]; codex fork child = records whose `turn_id` is a turn of the parent thread, and records without `turn_id` that lie before `subagent_history_start_ordinal` when that value points inside the file [codex §1; oracle-qa]; any other copy decision SHALL be marked heuristic. Codex per-call tokens SHALL come from `token_usage_record` where present, which is not copied [codex §1], except that a `token_usage_record` whose `thread_id` names another thread SHALL be a copy with no owner, marked heuristic, and SHALL NOT count as a call of the holding thread. A continuation file is the same thread, not a copy. Out of scope: history copied into a different session id (Claude resume shares uuids across main files of different sessions [claude §1]). The owner SHALL be the first holding thread in processing order: `main`, then by start and native id, a thread after its parent. The claude key SHALL be the `uuid` of records with `isSidechain` true. The codex key SHALL be the record's `turn_id` (or `internal_chat_message_metadata_passthrough.turn_id`) in any thread except a non-fork child. In a codex fork child, a record without `turn_id` after line 1 SHALL be a copy with no owner when its ordinal is below the confirmed boundary (`subagent_history_start_ordinal` in 1..50000, with an ordinal below it on that line and one at or above it on the next), or, with no confirmed boundary, while every record since line 1 has line 1's timestamp. dig SHALL mark a copy `copied: "<owner alias>:<pos>"` (the owner's first record holding the key) or `copied_unowned: true`. When any record is copied, extract, dig and lookup SHALL add one `copied_history` warning with `count`, `first_ref` and `threads`.</statement>
  <rationale>Without dedupe, fork children double turns and tokens. turn_id identity is preferred; the boundary field confirms it (valid in the oracle samples, unclear in the profile [codex §1]). Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0051.AC1" ears="event" when="two Claude fork subagent files share 82 uuids" system="extract" shall="count those records once"/>
    <criteria id="FR-TRNS-0051.AC2" ears="event" when="a Codex fork child copies 10 parent records" system="extract" shall="exclude them from the child's turn and token totals"/>
    <criteria id="FR-TRNS-0051.AC3" ears="event" when="dig addresses a copied record by its own ref" system="dig" shall="return it marked copied with the owning ref"/>
    <criteria id="FR-TRNS-0051.AC4" ears="event" when="a Codex thread holds 3 `token_usage_record` entries whose `thread_id` is another thread's" system="extract" shall="count none of them in that thread's calls or tokens and mark them copied"/>
  </acceptance>
  <implementationNotes>Implemented: engine/dig-index.ts, engine/dig-emit.ts, output-types.ts, schemas.ts (dig entry `copied_heuristic: true` when the copy decision is heuristic; `copied` or `copied_unowned` stay). dialects/codex-events.ts (`usage`: a foreign `thread_id` marks the record copied, heuristic, ownerless).</implementationNotes>
</req>

## extract Output

### FR-TRNS-0060 Session section

<req id="FR-TRNS-0060" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0015, FR-TRNS-0069"
     implementation="Implemented">
  <title>extract session summary</title>
  <statement>The extract result SHALL hold a `session` object: agent, session id, store kind (copilot only: cli or vscode), cwd, files read with byte size and line count, models seen, agent versions seen, start, end and wall time, include switches in effect. `session.files` SHALL hold the first `top_n` files `{path, bytes, lines}`; when there are more, `files_omitted` and `files_total {count, bytes, lines}` SHALL follow. `models` SHALL be omitted when the format does not record model, and `start`, `end`, `wall_s` when it records no timestamps. Where available the session SHALL also hold `start_offset`, `approx`, `tokens` (session sums the format records), `context_snapshot`, `sqlite`, `workspace` and `path_classes {table, name?, count}`; include switches SHALL be in `switches`.</statement>
  <rationale>User: the overview starts with a session summary. Inferred: the field list, from what the formats record. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0060.AC1" ears="event" when="extract runs on a Codex session" system="extract" shall="report cwd from session_meta and every model named by turn_context"/>
  </acceptance>
  <implementationNotes>Implemented: engine/overview.ts:sessionOf, dialects/codex-events.ts, dialects/copilot-cli.ts, output-types.ts.</implementationNotes>
</req>

### FR-TRNS-0061 Thread rows

<req id="FR-TRNS-0061" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0041, FR-TRNS-0050, FR-TRNS-0068, FR-TRNS-0073"
     implementation="Implemented">
  <title>One summary row per thread</title>
  <statement>The extract result SHALL hold one row per thread: alias, native id, role or name, model(s), effort where recorded, parent alias, spawn ref, ref range, turns, model calls, tokens by class per model (FR-TRNS-0068), peak context per call, first call's input and cached tokens, start, end, span, tool calls, failed calls and failed or aborted turns (`failed_turns`, FR-TRNS-0073), API errors (`api_errors`: claude `<synthetic>` groups, FR-TRNS-0068), inter-agent messages sent and received. A thread row SHALL hold `advisor_tokens`, a list per advisor model `{model, calls, input, output, cache_read, cache_write}` summed from Claude `usage.iterations` items of type `advisor_message`, absent when there are none; these tokens SHALL NOT be in `tokens`, `peak_context` or `first_call`. Row fields SHALL be named alias, id, role, models, effort, parent, spawn_ref, refs, turns, model_calls, tokens, peak_context `{tokens, ref}`, first_call `{input, cache_read}`, start, end, span_s, tool_calls (call layer), failed_calls `{count, by_method}`, layers (codex), msgs_sent, msgs_received, failed_turns, api_errors, each omitted when not recorded.</statement>
  <rationale>User: thread summaries. Inferred: the field list. Tokens per model so the consumer can apply its own prices; first-call tokens, effort and message counts serve the consumer's Metrics. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0061.AC1" ears="event" when="a Claude subagent made 40 model calls on one model" system="extract" shall="report 40 calls and its input, cache_read, cache_write and output tokens for that model"/>
    <criteria id="FR-TRNS-0061.AC2" ears="event" when="a Codex child has agent_role worker and effort high" system="extract" shall="report role worker and effort high on its row"/>
  </acceptance>
  <implementationNotes>Implemented: engine/analyzer.ts, engine/thread-data.ts, engine/overview.ts:threadRow, dialects/claude-facts.ts.</implementationNotes>
</req>

### FR-TRNS-0062 Turn rows

<req id="FR-TRNS-0062" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0066, FR-TRNS-0034"
     implementation="Implemented">
  <title>Turn rows with tokens and collapsed call runs</title>
  <statement>Per thread, extract SHALL list turns: ref range, start, duration, status (`ok`, `failed`, `aborted` or `canceled` per FR-TRNS-0073, where recorded), origin where recorded, prompt (whole if not large, else its descriptor with ref), injected inputs counted per kind or tag, model calls, tokens by class, calls per model call (max and mean), aliases of subagents spawned in the turn, and the calls in order, where a run of at least `collapse_min` consecutive calls with the same normalized tool name SHALL collapse into one item `{tool, count, failed, refs: <first>-<last>}`. An uncollapsed call SHALL be `{tool, ref, failed?}`; a collapsed run's `failed` SHALL count failed operations once each and appear only when per-call failures are recorded. Turn row fields SHALL be named refs, start, duration_s, origin, status, prompt, injected, model_calls, tokens, calls_per_model_call `{max, mean}`, spawned, calls.</statement>
  <rationale>User: "runs of similar calls collapsed with ref ranges". Inferred: same tool name = similar; tokens per turn and spawned aliases give the consumer cost per phase; calls per model call show batching. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0062.AC1" ears="event" when="a turn holds 12 consecutive Read calls between main:100 and main:140" system="extract" shall="emit one item Read x12 with refs main:100-140"/>
    <criteria id="FR-TRNS-0062.AC2" ears="event" when="a main-thread turn spawns s01e9dd6b and makes 6 model calls" system="extract" shall="report the turn's tokens by class and list s01e9dd6b"/>
  </acceptance>
  <implementationNotes>Implemented: engine/turns.ts, engine/overview.ts:turnRow, engine/overview-calls.ts, engine/prompt-bound.ts.</implementationNotes>
</req>

### FR-TRNS-0063 Aggregates

<req id="FR-TRNS-0063" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0080, FR-TRNS-0082, FR-TRNS-0083"
     implementation="Implemented">
  <title>Session aggregates with refs</title>
  <statement>extract SHALL aggregate per session and per thread, each item with its count and its first `top_n` refs plus the omitted count: files (path, op read/write/edit/delete/list/search, method, count, output chars of reads, marked shared when one shell command read several files); tools (normalized name, calls, failures, per layer for codex); skills loaded and skills available, separately; rules and instructions; hooks (event, runs, failures, total duration); web requests (URL or query); MCP calls (server, tool, count, failures); subagent spawns (alias, type, model, spawn arguments the format records, for example Codex `fork_context`/`fork_turns`, Claude `run_in_background`). Lists SHALL be ordered by count, descending. File ops SHALL be read, write, append, edit, delete, list, search, copy, move, create, or `unspecified` when the source gives none, and each file item SHALL list every method that found it. `read_chars` SHALL come only from calls that read exactly one file, and `shared: true` SHALL mark a read when one call has more than one shell-heuristic read. Every item SHALL carry `count`, `refs` and `omitted`; session lists sit under `aggregates.session`, per-thread lists under `aggregates.threads[alias]`. `skills_available` SHALL be `{listings, names}`. `hooks` SHALL be omitted when the format does not record hooks; hook items are `{event, name, runs, failed, duration_ms}`, web items `{kind: url|query, value}`, and each spawn call is one item `{alias, type, model, args}`. `skills_available.names` SHALL be a list like the others: shown from `offset`, cut to `top_n` by the item cut, the names after the shown ones counted in `omitted_items["skills_available.names"]`.</statement>
  <rationale>User: "files, tools, skills, hooks, web and warnings aggregated with refs". Inferred: op set, ordering, loaded vs available, read volume. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0063.AC1" ears="event" when="a file is read 30 times and top_n is 20" system="extract" shall="list the file with count 30, 20 refs and 10 omitted"/>
    <criteria id="FR-TRNS-0063.AC2" ears="event" when="a Codex session spawns a child with fork_context true" system="extract" shall="report fork_context true on that spawn"/>
    <criteria id="FR-TRNS-0063.AC3" ears="event" when="a session lists 727 available skill names and extract runs with top_n 20 and offset 0" system="extract" shall="show 20 names and count 707 in omitted_items skills_available.names"/>
  </acceptance>
  <implementationNotes>Implemented: engine/aggregates.ts, engine/overview-agg.ts, engine/overview.ts.</implementationNotes>
</req>

### FR-TRNS-0064 Warnings section

<req id="FR-TRNS-0064" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0037, FR-TRNS-0070"
     implementation="Implemented">
  <title>extract warnings always returned</title>
  <statement>The extract `warnings` list SHALL hold the FR-TRNS-0037 warnings, unrecorded metrics (FR-TRNS-0070), unlinked threads, source warnings, anomalies and copied-history notes, and SHALL never be cut by the budget. Warnings SHALL be deduplicated per code and key, a repeat adding to `count` and merging `threads`; `warnings` SHALL count in the bytes measured against the budget.</statement>
  <rationale>User: warnings aggregated. Inferred: exempt from the budget, since a cut warning defeats "explicitly writing if something goes wrong". Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0064.AC1" ears="event" when="extract overflows its budget" system="extract" shall="still return every warning"/>
  </acceptance>
  <implementationNotes>Implemented: extract.ts, engine/warnings.ts, engine/budget.ts.</implementationNotes>
</req>

### FR-TRNS-0065 Overview budget

<req id="FR-TRNS-0065" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0003, FR-TRNS-0071"
     implementation="Implemented">
  <title>extract budget: cut in order, then page, nothing lost</title>
  <statement>extract SHALL treat `budget_bytes` (default 25000) as a soft target for its serialized result: while over it, extract SHALL cut sections in priority order (FR-TRNS-0071) down to an uncut part; when that part alone exceeds the target, extract SHALL page it down to the target under the output ceiling (FR-TRNS-0100) and SHALL say that it overflowed. Detail cut SHALL stay reachable: the result SHALL list what was cut, each with a follow-up call, and following those calls SHALL reach every cut item (FR-TRNS-0100). The result SHALL carry `overflowed` (boolean) next to `cut`, and the `budget_exceeded` warning SHALL give the uncut size and the budget. The measured size SHALL include `warnings` and `cut`. The `budget_exceeded` warning SHALL then give the cut size and the budget and say what was paged.</statement>
  <rationale>User: the budget is a soft target; cut by priority to an always-shown uncut part; the output says it overflowed. Default about 25 KB is user-given. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0065.AC1" ears="event" when="a 17-line session's overview is 6 KB" system="extract" shall="cut nothing and return an empty cut list"/>
    <criteria id="FR-TRNS-0065.AC2" ears="event" when="a synthetic 100-thread session's uncut part is 40 KB" system="extract" shall="return a result at or under budget_bytes with overflowed true, a budget_exceeded warning and a cut entry naming the call for each paged part"/>
    <criteria id="FR-TRNS-0065.AC3" ears="event" when="the cut calls of a synthetic 150-thread session are followed from the default extract" system="extract" shall="reach all 151 thread rows and all 150 read files, each output at or under 28,000 bytes"/>
  </acceptance>
  <implementationNotes>Implemented: engine/budget.ts:fitToBudget, params.ts; engine/page.ts (paging).</implementationNotes>
</req>

### FR-TRNS-0071 Overview cut order

<req id="FR-TRNS-0071" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0003"
     implementation="Implemented">
  <title>Order of cuts and the uncut part</title>
  <statement>Over budget, extract SHALL cut in this order, stopping when the result fits: (1) gap lists → `gap_counts`; (2) task-ledger and instruction-load timelines → per-thread counts; (3) subagent turn rows → none (thread rows remain); (4) per-thread aggregates, per-thread `output_chars` on thread rows (when no `area` is given) and `spawn_rows` → none; (5) main turn rows → `turn_ranges`, at most `top_n` even chunks of consecutive turns `{refs, turns, model_calls, tokens, tool_calls, failed}`; (6) refs of aggregate and diagnostics items → counts, keeping `first_ref` and `last_ref`; (7) aggregate items beyond the first `top_n` → `omitted_items`; (8) compaction lists → `compaction_counts`; (9) diagnostics measure lists (`output_by_class`, `context_jumps`, `repeated_calls`, `rewritten_files`, `cross_thread_reads`, `cache_drops`) → their first max(1, floor(`top_n`/2)) items, the rest counted in `diagnostics.omitted_items`; event lists are not shortened. Diagnostics lists SHALL be capped at `top_n` when collected. The uncut part SHALL be what remains after step 9: session, stats and facets (FR-TRNS-0074), thread rows, turn ranges, session aggregates and diagnostics lists (counts only), gap, compaction and timeline counts, warnings and the `cut` list. Each `cut` entry SHALL be `{removed, call: {subcommand: "extract", area?, sections}}`, naming the extract call that shows what was removed.</statement>
  <rationale>The measured largest session (91 files, 376 prompts) cannot fit 25 KB with one row per turn. The main thread is cut last because the consumer reads phases from it. Inferred: step 9, the turn-range shape and the cut-entry shape.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0071.AC1" ears="event" when="step 3 brings a session's result under budget" system="extract" shall="keep main turn rows and per-thread aggregates uncut"/>
    <criteria id="FR-TRNS-0071.AC2" ears="event" when="extract cuts subagent turn rows" system="extract" shall="list a cut entry naming an extract call with area set to those aliases"/>
  </acceptance>
  <implementationNotes>Implemented: engine/budget.ts (entriesOf, assemble, CUT_STEPS), engine/diagnostics-shape.ts, engine/overview.ts:turnRanges.</implementationNotes>
</req>

### FR-TRNS-0072 extract area

<req id="FR-TRNS-0072" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0092"
     implementation="Implemented">
  <title>extract narrowed to threads or ranges</title>
  <statement>extract SHALL accept an optional `area` (FR-TRNS-0092) and, when given, SHALL build thread rows for the threads the area names, and turn rows, gaps, aggregates, stats, facets and diagnostics from the named threads and ranges only, so a session with many threads can be read in pages of thread aliases; `session` SHALL keep whole-session scope. An unknown alias SHALL return `invalid_area`. An area that names a range SHALL add one `anomaly` warning (`area_range_thread_fields`) and leave the whole-thread fields (`time`, `output_chars`, `cache_read_share`, `last_text`, `subtree.active_s`) out of those thread rows.</statement>
  <rationale>Gives each cut a follow-up that returns overview rows rather than raw entries. Inferred: the range warning and the whole-thread fields it leaves out.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0072.AC1" ears="event" when="extract runs with area s01e9dd6b" system="extract" shall="return turn rows and the thread row of that thread only"/>
  </acceptance>
  <implementationNotes>Implemented: engine/overview.ts (`wholeThreads`): an area item naming a whole thread keeps time, output_chars, cache_read_share, last_text and subtree.active_s; only a range leaves them out. Verified by test; no code change was needed.</implementationNotes>
</req>

### FR-TRNS-0056 extract sections

<req id="FR-TRNS-0056" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0065, FR-TRNS-0074"
     implementation="Implemented">
  <title>extract returns only the requested sections</title>
  <statement>extract SHALL accept an optional `sections` list naming top-level result sections (`session`, `stats`, `facets`, `threads`, `turns`, `aggregates`, `diagnostics`, `gaps`, `cut`) and SHALL return only those, plus `warnings`, which are always returned (FR-TRNS-0064), and `cut` when the budget cut something. Default: every section. Analysis SHALL be unchanged by the selection (FR-TRNS-0039); the budget (FR-TRNS-0065) SHALL apply to the selected sections only. An unknown section name SHALL return `invalid_parameter` naming it. `warnings` SHALL also be accepted as a section name; `turn_ranges` SHALL go with `turns`, `gap_counts` with `gaps`, and `overflowed` with `cut`. When the budget cut something, `cut` SHALL be returned even if not selected.</statement>
  <rationale>Lets a caller that needs only numbers (for example `stats,facets`) pay about 2 KB instead of the full overview. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0056.AC1" ears="event" when="extract runs with sections stats,facets" system="extract" shall="return only stats, facets and warnings"/>
    <criteria id="FR-TRNS-0056.AC2" ears="unwanted" if="sections names `summary`" system="the transcript command" shall="return invalid_parameter naming summary"/>
  </acceptance>
  <implementationNotes>Implemented: params.ts:SECTION_NAMES, index.ts, errors.ts, engine/budget.ts.</implementationNotes>
</req>

### FR-TRNS-0074 Facets and stats

<req id="FR-TRNS-0074" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0039, FR-TRNS-0063, FR-TRNS-0070, FR-TRNS-0071"
     implementation="Implemented">
  <title>extract facets and stats</title>
  <statement>The extract result SHALL hold `stats` and `facets`, computed from raw records (FR-TRNS-0039) over the session, or over the threads and ranges of `area` when given (FR-TRNS-0072). `stats` SHALL give session totals: threads, turns, user prompts, injected inputs, model calls, tool calls, failed calls, failed or aborted turns, file reads, writes, edits and deletes, distinct files, web requests, MCP calls, skills loaded, hook runs, subagents spawned, tokens by class, and wall time. `facets` SHALL give, per dimension, a list of `{value, count}` sorted by count descending: tool (normalized name), record type (discriminator value), entry role, file op, artifact method, file op by method, model, thread, skill, rule or instruction file, hook event, MCP server, web host, injected-input kind, failed tool. Values beyond the first `top_n` of a dimension SHALL fold into one `{value: "other", count, distinct}` item. A metric or dimension the format does not record SHALL be omitted and reported per FR-TRNS-0070, never given as 0. `stats.advisor_tokens {calls, input, output, cache_read, cache_write}` SHALL sum the advisor sub-calls in scope, outside `stats.tokens`. `prompts` SHALL count every record with role prompt (a codex UserMessage within a running turn included), at least one per turn a prompt started. Facet `item_type` SHALL count item-layer records by item type (codex `item_completed` `item.type`), once per record, and SHALL be absent where the format has no item layer. Stats SHALL be named threads, turns, prompts, injected, model_calls, tool_calls (call layer), failed_calls (each operation once), failed_turns, `all_methods {file_reads, file_writes (write, append, create), file_edits, file_deletes, distinct_files}` (every method mixed, given after `file_scopes`, FR-TRNS-0102), web_requests, mcp_calls, skills_loaded, hook_runs, subagents, tokens, wall_s (exact times only). Facet dimensions SHALL be named tool, record_type, role, file_op, method, file_op_method, model, thread, skill, rule, hook_event, mcp_server, web_host, injected_kind, failed_tool, permission_denial, hook_block, intervention_kind; ties sort by value. Where failures are recorded for some tools only, a `failed_calls` of 0 SHALL be omitted.</statement>
  <rationale>User: "extract sub-command should provide facets (like with web searches with counts) and stats: how many tool calls by type, user inputs, file reads, turns, etc." Inferred: the dimension list, the stats list, folding into "other" by `top_n`. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0074.AC1" ears="event" when="a session makes 12 Read, 5 Bash and 1 Write calls" system="extract" shall="return a tool facet listing Read 12, Bash 5, Write 1 in that order and stats tool calls 18"/>
    <criteria id="FR-TRNS-0074.AC2" ears="event" when="a tool facet has 30 distinct values and top_n is 20" system="extract" shall="list 20 values and one other item with the remaining count and distinct 10"/>
    <criteria id="FR-TRNS-0074.AC3" ears="event" when="extract runs on a Cursor session without include_sqlite" system="extract" shall="omit the model facet and token stats and report them not recorded"/>
    <criteria id="FR-TRNS-0074.AC4" ears="event" when="extract runs with area set to one subagent alias" system="extract" shall="compute stats and facets from that thread only"/>
    <criteria id="FR-TRNS-0074.AC5" ears="event" when="a codex main thread has 11 turns and 14 UserMessage items, 3 of them inside running turns" system="extract" shall="give prompts 14, turns 11 and item_type UserMessage 14"/>
  </acceptance>
  <implementationNotes>Implemented: engine/stats.ts (promptRecords, item_type), engine/overview-stats.ts, engine/overview-stats.ts, engine/recorded.ts.</implementationNotes>
</req>

### FR-TRNS-0066 Turn boundaries per agent

<req id="FR-TRNS-0066" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0036"
     implementation="Implemented">
  <title>What starts a turn per agent</title>
  <statement>A turn SHALL start at a prompt, per agent: claude main thread = a `user` record with `origin.kind` human, not a tool result, `isMeta` not true; in a thread that records no `origin` on any record (older versions), a non-meta `user` record whose content is a string or text list [claude §3/4; oracle-qa]; claude subagent thread = its first record and each later non-meta, non-tool-result `user` record (defined metric; no recorded turn field [oracle-qa]); codex = `event_msg:task_started`, ended by `task_complete` or `turn_aborted` with the same `turn_id`, its prompt being the `UserMessage` item (fork children have none) [codex §4; oracle-qa]; copilot CLI = `user.message` [copilot S1 §4]; copilot VS Code = one element of `requests[]` [copilot S4 §4]; cursor = a `user` record containing `<user_query>` [cursor §4; oracle-qa]. On the claude main thread, peer, task-notification, scheduled and system messages, system reminders and tagged injections SHALL be injected inputs counted on the current turn with their origin, not turn starts; a record with `turnOrigin` `sdk` or opening with `<command-message>` SHALL be a prompt (FR-TRNS-0115). No phase names SHALL be hard-coded. On the claude main thread, interrupt markers (`interruptedMessageId` or `[Request interrupted by user]`), `isCompactSummary` records and `queued_command` attachments SHALL be injected inputs of kinds `interrupt`, `compaction-summary` and `queued_command` or `queued_notification`. A cursor user record with no wrapper tag SHALL also start a turn. A codex `task_complete` with `error` SHALL give turn status `failed`, and `turn_aborted` status `aborted`. The codex entry role `prompt` SHALL belong to every `UserMessage` item (the turn's prompt and each mid-turn message, which also stays an injected input `mid_turn_user` of its turn); `task_started` SHALL start the turn with role `metadata`.</statement>
  <rationale>Generic turns let the consumer derive phases from main-thread turns (intent: no hard-coded phase names). Rules follow the oracle answer keys. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0066.AC1" ears="event" when="a Claude main-thread user record has origin.kind task-notification" system="the engine" shall="count it as an injected input on the current turn"/>
    <criteria id="FR-TRNS-0066.AC2" ears="event" when="a Cursor user record holds only `&lt;timestamp&gt;` and `&lt;git_status&gt;` wrappers" system="the engine" shall="not start a turn"/>
    <criteria id="FR-TRNS-0066.AC3" ears="event" when="a Codex task_started has no matching end" system="extract" shall="report the turn with end and duration not recorded"/>
    <criteria id="FR-TRNS-0066.AC4" ears="event" when="a codex turn holds two UserMessage items" system="lookup with role prompt" shall="match both items and not the task_started record"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude-facts.ts, dialects/claude-attach.ts, engine/turns.ts, dialects/codex-events.ts, dialects/cursor-facts.ts; dialects/codex-events.ts, dialects/codex-items.ts.</implementationNotes>
</req>

### FR-TRNS-0067 Tokens only

<req id="FR-TRNS-0067" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="FR-TRNS-0031"
     implementation="Implemented">
  <title>Token counts without cost</title>
  <statement>The command SHALL report token counts and SHALL NOT compute cost, prices or currency values; no section it derives (session, threads, turns, aggregates) SHALL hold one. Cost values recorded inside session records (Claude `cost-state`, Copilot `cost`, `totalNanoAiu`, `copilotCredits`, `totalPremiumRequests`) are session content, emitted or excluded by the exclude lists like any other field.</statement>
  <rationale>User: "Tokens only. No cost or prices in the tool." Inferred: recorded cost fields are data under the exclude lists.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0067.AC1" ears="event" when="extract runs on a Claude session holding cost-state records" system="extract" shall="emit no cost, price or currency field in session, thread, turn or aggregate sections"/>
  </acceptance>
  <implementationNotes>Implemented: output-types.ts, engine/overview.ts.</implementationNotes>
</req>

### FR-TRNS-0068 Model calls and tokens per agent

<req id="FR-TRNS-0068" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0070"
     implementation="Implemented">
  <title>Model-call counting and token classes per agent</title>
  <statement>Token classes SHALL be `input` (uncached), `cache_read`, `cache_write`, `output`, and `reasoning` as a subset of output where the format records it; no class SHALL be counted twice. Per agent:
- claude: one call per `message.id` within a file, usage from the group's last record, never summed across the group; `<synthetic>` groups excluded from calls, tokens and models and counted as API errors; model = `message.model`; input = `input_tokens`, cache_read = `cache_read_input_tokens`, cache_write = `cache_creation_input_tokens`; context per call = input + cache_read + cache_write [claude §5; oracle-qa].
- codex: one call per `token_usage_record` `response_id` of this thread (its `thread_id` absent or the thread's own; another thread's is a copy, FR-TRNS-0051), else per `token_count` event with non-null info whose `total_token_usage` differs from the previous event, using `last_token_usage` [codex §5; oracle-qa]; input = `input_tokens` − `cached_input_tokens`, cache_read = `cached_input_tokens`, cache_write = `cache_write_input_tokens` where present (whether it sits inside `input_tokens` is unverified), output = `output_tokens`, reasoning = `reasoning_output_tokens` (inside output); context per call = `input_tokens` [oracle-qa]; cumulative fields carry across continuation files and SHALL NOT be summed per file; model = `turn_context.model` of the call's turn (only 37 of 1,260 records carry `model`) [codex §5].
- copilot CLI: one call per distinct `assistant.message` `messageId` with its `outputTokens`; per-call input and context not recorded [copilot S1 §5]; session input, cache and output = the sum over `session.shutdown` events, each covering its own run segment, with `tokenDetails.input` as uncached input [oracle-qa]; `currentTokens` of the last shutdown as the session context snapshot.
- copilot VS Code: calls per request = `toolCallRounds` length; request `result.metadata.promptTokens` and `outputTokens` where present (162 of 246 requests); `promptTokens` is the context of the request's first model call [copilot S4 §5; oracle-qa]; model = `modelId`, else `result.metadata.resolvedModel`.
- cursor: tokens, models and calls not recorded in JSONL [cursor §5; oracle-qa].
Compaction events SHALL be listed with pre and post tokens where recorded, and the context window number where recorded (codex `compacted.window_number`, as `window`). claude: when `usage.iterations` holds more than one `message` item, context per call SHALL use the last one; `advisor_message` items SHALL go only to `advisor_tokens`; the `advisor` server tool SHALL count as a tool call and its result as opaque characters. codex: model SHALL be the `token_usage_record` `model` when present, else `turn_context.model`; `token_count` events SHALL be used only while the thread has had no `token_usage_record`; input SHALL be clamped at 0. copilot VS Code: `promptTokens` SHALL count as input and as the context of the request's first model call, with `result.usage` as fallback, and model SHALL be `modelId` unless absent or `auto`.</statement>
  <rationale>Each format records usage differently; summing Claude group records, raw Codex token_count events, or Codex input plus cached double-counts [claude §5, codex §5, oracle-qa]. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0068.AC1" ears="event" when="a Claude message.id has 3 records with identical usage" system="the engine" shall="count one call with that usage once"/>
    <criteria id="FR-TRNS-0068.AC2" ears="event" when="a Codex call records input_tokens 1000 and cached_input_tokens 800" system="the engine" shall="report input 200 and cache_read 800"/>
    <criteria id="FR-TRNS-0068.AC3" ears="event" when="a Copilot CLI session has three session.shutdown events" system="extract" shall="report session tokens as their sum"/>
    <criteria id="FR-TRNS-0068.AC4" ears="event" when="a Claude subagent's meta.json says opus and its records say claude-opus-5-5" system="extract" shall="report model claude-opus-5-5"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/copilot-cli.ts (context_snapshot = `currentTokens` of the last shutdown). dialects/codex-events.ts (foreign `thread_id` records are copies, not calls).</implementationNotes>
</req>

### FR-TRNS-0069 Timing

<req id="FR-TRNS-0069" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0070"
     implementation="Implemented">
  <title>Times, durations and idle gaps</title>
  <statement>Times SHALL be emitted as ISO-8601 UTC; where the source records a non-UTC offset (Cursor `<timestamp>` tags), the original offset SHALL be kept in an added field. Sources: claude, codex, copilot CLI = record `timestamp` [claude §6, codex §6, copilot S1 §6]; codex turn `duration_ms` where present; copilot VS Code = request `timestamp` (epoch ms) and `result.timings.totalElapsed` [copilot S4 §6]; cursor = `<timestamp>` tags, minute resolution, labelled approximate, plus SQLite times when included [cursor §6]. A tool call's duration SHALL be result time minus call time; a negative difference SHALL be reported as an anomaly warning and no duration. Per thread, extract SHALL list gaps longer than `gap_seconds` between consecutive timestamped entries in file order, not time order (Claude timestamps step backward within a file [oracle-qa]), with the refs on both sides. The source offset SHALL be kept once as `session.start_offset`, with `session.approx: true`; approximate times SHALL produce no gaps and no `stats.wall_s`. A gap item SHALL be `{s, from, to, next_role, next_reasoning_tokens, next_thinking_ms}`. Negative durations SHALL give one `anomaly` warning with `count` and `first_ref`. Durations, gaps, spans and wall times in seconds SHALL be rounded to 0.1 s. A thread row SHALL carry `steps {longest?: {ms, from, to}, backward}`: the longest step between consecutive timed entries in file order in exact milliseconds, the first on ties, with both refs, and the count of steps to an earlier time than the entry before. A thread row SHALL carry `created` where the format records a thread creation time (codex `session_meta.payload.timestamp`); it can precede `start`.</statement>
  <rationale>User asked for timing. Gap listing serves the consumer's "gaps > 60 s" metric. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0069.AC1" ears="event" when="two consecutive entries of main are 75 s apart" system="extract" shall="list one gap of 75 s with both refs"/>
    <criteria id="FR-TRNS-0069.AC2" ears="event" when="a tool result is timestamped 2 s before its call" system="extract" shall="omit that duration and add one anomaly warning"/>
    <criteria id="FR-TRNS-0069.AC4" ears="event" when="three gaps of main measure 3300.111 s, 3300.122 s and 3300.111 s and 163 steps go back in time" system="extract" shall="give steps.longest ms 3300122 with the refs of the second gap and backward 163"/>
    <criteria id="FR-TRNS-0069.AC5" ears="event" when="a codex child's session_meta payload timestamp is 20:56:09.357Z and its first record is at 21:08:02.507Z" system="extract" shall="give created 20:56:09.357Z and start 21:08:02.507Z"/>
    <criteria id="FR-TRNS-0069.AC3" ears="event" when="agent is cursor and include_sqlite is false" system="extract" shall="label session start approximate and per-call durations not recorded"/>
  </acceptance>
  <implementationNotes>Implemented: engine/analyzer.ts:noteTime (steps), dialects/codex-events.ts:sessionMeta (created), engine/overview.ts; extract.ts (`tool_durations` in ROW_METRICS: Cursor reports per-call durations not recorded); engine/analyzer.ts, engine/stats.ts, engine/thread-data.ts.</implementationNotes>
</req>

### FR-TRNS-0070 Unavailable is not zero

<req id="FR-TRNS-0070" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     implementation="Implemented">
  <title>Unrecorded metrics reported as not recorded</title>
  <statement>A metric the format or the active sources do not record SHALL be omitted from rows and reported once as a `not_recorded` warning with the metric name, the threads it applies to, and the reason (format does not record it, or which switch supplies it). It SHALL NOT be emitted as 0. The `not_recorded` warning SHALL list `threads` up to 5 aliases, else `all_threads: true`, with the reason `the format does not record it` or `needs <switch>`; metrics with one reason and the same threads SHALL share one warning that names each of them (FR-TRNS-0120). A format that records failures for some tools only SHALL get one `per_call_failures(partial)` warning, and a format that records times but whose session holds none a `timestamps` warning. Facts a format never records that callers ask for SHALL also be named once each as `not_recorded` with a reason: claude `context_window_limit`, `tool_call_duration` (time.tool_s is derived from timestamps), `message_delivery`; codex `reasoning_text` (encrypted_content and summary only), `tool_call_duration`; copilot CLI `per_call_input_tokens`, `per_subagent_input_tokens`, `context_window_limit`, `tool_call_duration`; copilot VS Code `per_round_tokens`, `cache_tokens`, `context_window_limit`, `per_record_timestamps`, `thinking_tokens`.</statement>
  <rationale>A zero reads as a measurement; Cursor tokens, Codex hooks and Copilot CLI per-call input are absent, not zero [cursor §5, codex §9, copilot S1 §5]. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0070.AC1" ears="event" when="extract runs on a Codex session" system="extract" shall="report hooks not recorded once and emit no hook count of 0"/>
    <criteria id="FR-TRNS-0070.AC2" ears="event" when="extract runs on a Cursor session" system="extract" shall="emit no token field on any thread row"/>
    <criteria id="FR-TRNS-0070.AC3" ears="event" when="extract runs on a Claude session" system="extract" shall="warn that context_window_limit, tool_call_duration and message_delivery are not recorded, each with its reason"/>
  </acceptance>
  <implementationNotes>Implemented: engine/stats.ts, extract.ts; tables/claude.ts, tables/codex.ts, tables/copilot.ts (partialNotRecorded).</implementationNotes>
</req>

### FR-TRNS-0073 Failure per agent

<req id="FR-TRNS-0073" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0036, FR-TRNS-0070"
     implementation="Implemented">
  <title>What counts as a failed call per agent</title>
  <statement>A tool call SHALL count as failed, with its method (`format` or `text-heuristic`), when: claude = its `tool_result.is_error` is true (format) [claude §7]; codex = output text `Script failed` or `Process exited with code N` with N not 0 (text-heuristic), or an item `CommandExecution` with status failed or nonzero `exit_code`, `FileChange` failed, `McpToolCall` not completed (format) [codex §7; oracle-qa]; copilot CLI = `tool.execution_complete.success` false (format) [copilot S1 §7]; copilot VS Code = `resultDetails.isError` true (format), recorded for MCP tool parts only; for other tool parts per-call failure is not recorded, and a request with `errorDetails` or `isCanceled` counts as a failed or canceled turn [copilot S4 §4, §7]; cursor = per-call failure not recorded; a `turn_ended` with status error or aborted counts as a failed or aborted turn [cursor §2]. For codex, an output record and an item record of one failing operation SHALL both be listed, each with its layer (`call` or `item`) [oracle-qa], and Codex tool and failure counts SHALL be reported per layer. The call and the item of one failing codex operation SHALL both show `failed` in the turn's calls and `layers` but count once in `failed_calls`. A codex `McpToolCall` with a non-null `error` SHALL count as failed. A VS Code `isCanceled` request SHALL give turn status `canceled`, and `errorDetails` status `failed`.</statement>
  <rationale>The consumer counts failed calls; without one rule per agent the counts differ by implementer. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0073.AC1" ears="event" when="a Claude tool_result has is_error true" system="extract" shall="count one failed call with method format"/>
    <criteria id="FR-TRNS-0073.AC2" ears="event" when="a Codex exec_command output contains `Process exited with code 2`" system="extract" shall="count one failed call with method text-heuristic"/>
    <criteria id="FR-TRNS-0073.AC3" ears="event" when="a Cursor turn_ended has status error" system="extract" shall="count one failed turn and report per-call failures not recorded"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude-facts.ts, dialects/codex-content.ts, dialects/codex-items.ts, dialects/copilot-vscode-facts.ts, dialects/cursor-facts.ts, engine/analyzer.ts, engine/aggregates.ts.</implementationNotes>
</req>

## Harness Diagnostics

Every item below is a stats number, a facet, or a top_n list with refs; each names its cut slot in FR-TRNS-0071. Diagnostics live in the `diagnostics` section unless they extend rows, stats or facets.

### FR-TRNS-0052 Call roles

<req id="FR-TRNS-0052" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0036"
     implementation="Implemented">
  <title>Per-agent call roles for diagnostics</title>
  <statement>For each agent the engine SHALL hold, as data in code, a map from normalized tool name (and, for shell commands, leading verb) to call roles used by the diagnostics: `wait` (waits on subagents or background tasks, for example Codex `wait_agent`, `wait` [codex §7], Claude `Monitor` [claude §7]), `sleep` (shell `sleep`), `status` (status or listing polls, for example Codex `list_agents` [codex §7]), `ask_user` (Claude `AskUserQuestion` [claude §7], Codex `request_user_input` [codex §7], Cursor `AskQuestion` [cursor §7], VS Code `vscode_askQuestions` [copilot S4 §7]), `plan` (Claude `TodoWrite`, `TaskCreate`, `TaskUpdate` [claude §7], Codex `update_plan` [codex §7], VS Code `manage_todo_list` [copilot S4 §7], Cursor `TodoWrite` [cursor §7]). A tool with no role SHALL get none; diagnostics that need a role SHALL ignore it. claude SHALL also map `TaskOutput` → `wait`, `Sleep` → `sleep`, and `BashOutput`, `TaskList`, `TaskGet` → `status`; copilot CLI SHALL map only shell `sleep`. Claude `TodoWrite` is not in the format profile [claude §7]. The leading verb SHALL be the command word of the first statement after environment prefixes (`A=1 cmd`); a first statement of assignments only (`f=x; sleep 9`) SHALL have no verb. A command whose loop body runs `sleep` SHALL have the verb `sleep` (FR-TRNS-0116). A code-mode script call with no role of its own SHALL take the role of the calls it runs (FR-TRNS-0114).</statement>
  <rationale>Diagnostics must not hard-code tool names in their rules; the map is data the test loop may tune. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0052.AC1" ears="event" when="a Codex thread calls wait_agent" system="the engine" shall="give the call role wait"/>
    <criteria id="FR-TRNS-0052.AC2" ears="event" when="a Cursor thread calls AskQuestion" system="the engine" shall="give the call role ask_user"/>
    <criteria id="FR-TRNS-0052.AC3" ears="event" when="a Bash command is `f=/tmp/o; sleep 100; tail $f`" system="the engine" shall="give the call no role"/>
  </acceptance>
  <implementationNotes>Implemented: tables/copilot.ts (VS Code `shell:sleep` row).</implementationNotes>
</req>

### FR-TRNS-0059 Assistant text per turn

<req id="FR-TRNS-0059" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0062"
     implementation="Implemented">
  <title>Assistant text messages counted per turn</title>
  <statement>Each turn row SHALL carry the count of assistant text messages in the turn and the ref of the last one: claude `text` content blocks [claude §2]; codex `message` items with role assistant [codex §2]; copilot CLI `assistant.message` with non-empty `content` [copilot S1 §2]; copilot VS Code markdown response parts [copilot S4 §2]; cursor assistant `text` parts [cursor §2]. Cut slot: with turn rows (FR-TRNS-0071 steps 3 and 5). Turn rows SHALL carry `assistant_texts` (0 when none and the format records assistant text) and `last_text_ref`; an empty or whitespace-only text SHALL NOT count. Thread rows SHALL carry `assistant_texts {max, max_ref, mean, turns}` over the turns that record the metric, `max_ref` being the first entry of the first turn with the most texts.</statement>
  <rationale>Shows how often the agent reported progress and where its last word in a turn sits, without reading the text. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0059.AC1" ears="event" when="a turn holds 3 assistant text messages, the last at main:220" system="extract" shall="report count 3 and last ref main:220 on that turn row"/>
    <criteria id="FR-TRNS-0059.AC2" ears="event" when="turn 1 of the main thread has 1 assistant text and turn 2, starting at main:5, has 3" system="extract" shall="give the main thread row assistant_texts max 3 and max_ref main:5"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/assistant-text.ts, engine/overview.ts:turnRow, dialects/*-facts.ts.</implementationNotes>
</req>

### FR-TRNS-0075 Path classes and output characters

<req id="FR-TRNS-0075" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0039, FR-TRNS-0070, FR-TRNS-0080"
     implementation="Implemented">
  <title>Tool-output characters by caller path class, tool, thread and turn</title>
  <statement>extract SHALL accept `path_classes`, a list of `{pattern, class, instruction}` items (glob over artifact paths, first match wins; `instruction` optional boolean; default empty list); a path matching no pattern SHALL be class `unclassified`. For every tool result the engine SHALL count its output characters as recorded (the result text the model received: claude `tool_result` content [claude §7]; codex call-layer `function_call_output`/`custom_tool_call_output` output [codex §2]; copilot CLI `tool.execution_complete.result.content` [copilot S1 §2]; copilot VS Code `resultDetails` output [copilot S4 §7]; opaque values counted separately), and attribute it to the normalized tool, the thread, the turn, and the class of the call's file artifacts (class `mixed` when they span several classes; a call with none per the table rules below). The command SHALL report characters, not token estimates. Output: stats `tool_output_chars`; a session list of classes with characters and the refs of the top_n largest results per class; per thread row and per turn row, characters by class and by tool (top_n tools). Cursor tool output is not recorded in JSONL (FR-TRNS-0070) [cursor §7]. Cut slots: session class list refs step 6, items step 7; per-thread breakdown step 4; per-turn breakdown with turn rows. When `path_classes` is not given, a default class table kept as data SHALL apply, classing as `instruction` the paths of agent instruction locations common to the supported agents (agent config folders, skill, agent, workflow and rule folders, and instruction file names such as SKILL.md, AGENTS.md, CLAUDE.md, *.instructions.md); the result SHALL say which table applied. The default table SHALL be `generic-agent-instructions`, first match wins, `instruction` true except the last item: `**/SKILL.md`, `**/skills/**` → skill; `**/.*/agents/**`, `**/plugins/**/agents/*.md` → agent (FR-TRNS-0119); `**/.claude/commands/**` → command; `**/.cursor/rules/**`, `**/rules/**`, `**/*.mdc` → rule; `**/AGENTS.md`, `**/CLAUDE.md`, `**/GEMINI.md`, `**/copilot-instructions.md`, `**/*.instructions.md` → agents-file; `**/.github/prompts/**`, `**/*.prompt.md` → prompt; `**` → project. Under the default table a path-less call SHALL be class `project`; under a caller table an unmatched path stays `unclassified` and a path-less call `none`. The result SHALL name the table in `session.path_classes {table: caller|default, name?, count}`. Output SHALL be `diagnostics.output_by_class[] {class, chars, first_ref, last_ref, refs, omitted}` and, on thread and turn rows, `output_chars {chars, opaque, by_class, by_tool}`; opaque characters SHALL be in no class. Copilot VS Code output SHALL fall back to `toolSpecificData.terminalCommandOutput.text`, or for a subagent part `toolSpecificData.result`. The paths that class a call SHALL be: an explicit path field of its input (`file_path`, `path`, `notebook_path`, `filePath`); for a skill-load call, `skills/<name>/SKILL.md`; else the path tokens (`~`, `.`, `..` or a relative first segment, then one or more `/segment`; longer than 2 characters; no unresolved `$` variable) of its `command`, `cmd` or `pattern` field (a list of strings joined by spaces), or of a raw non-JSON input (a code-mode script: the inputs of its tool calls, FR-TRNS-0119); prose fields (prompts, messages, URLs) SHALL NOT class a call; and only when the input names no path, the call's file artifacts. Opaque characters SHALL stay out of every class. Codex item-layer output (CommandExecution `aggregated_output`, FileChange `stdout` and `stderr`, McpToolCall result text parts; image data opaque) SHALL be reported apart in `diagnostics.output_item_layer {chars, opaque, results, by_class, by_tool}`, classed by the command's path tokens and parsed paths together, and SHALL NOT count in stats, thread or turn output characters. Characters SHALL be counted as Unicode code points (an astral character, stored as a UTF-16 surrogate pair, counts once). A codex output given as a list of text parts SHALL count the sum of its parts, no separator between them.</statement>
  <rationale>Lets a caller split context spend into its own categories (for example instruction vs project files) without the tool knowing project names. Characters are exact; token estimates would be invented. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0075.AC1" ears="event" when="path_classes maps `**/skills/**` to instruction and a Read of skills/a/SKILL.md returns 4,000 characters" system="extract" shall="add 4,000 characters to class instruction for that tool, thread and turn"/>
    <criteria id="FR-TRNS-0075.AC2" ears="event" when="a shell command reads one file of class project and one of class instruction" system="extract" shall="attribute its output characters to class mixed"/>
    <criteria id="FR-TRNS-0075.AC3" ears="event" when="agent is cursor" system="extract" shall="report tool output characters not recorded"/>
    <criteria id="FR-TRNS-0075.AC4" ears="event" when="a Bash call runs `cd /w/repo &amp;&amp; cat skills/a/SKILL.md` and returns 500 characters" system="extract" shall="add 500 characters to class mixed (project and skill under the default table)"/>
    <criteria id="FR-TRNS-0075.AC5" ears="event" when="a Skill call loads skill hitl and returns 74 characters" system="extract" shall="add 74 characters to class skill"/>
    <criteria id="FR-TRNS-0075.AC6" ears="event" when="an Agent call's prompt names /w/skills/a/SKILL.md and /w/src/b.ts" system="extract" shall="class its output project under the default table"/>
    <criteria id="FR-TRNS-0075.AC7" ears="event" when="a Codex exec call outputs 4 characters and its CommandExecution item 6" system="extract" shall="give stats tool_output_chars 4 and output_item_layer chars 6"/>
    <criteria id="FR-TRNS-0075.AC8" ears="event" when="a Codex exec output is the two input_text parts `ab` and `c😀`" system="extract" shall="count 4 characters for that result"/>
  </acceptance>
  <implementationNotes>Implemented: tables/path-classes.ts, params.ts, engine/diag/output-chars.ts, engine/diag/index.ts, engine/overview.ts; engine/diag/roles.ts:classPathsOf, engine/diag/output-chars.ts. Iteration 10: engine/measure.ts (cpLen), dialects/codex-content.ts (outText), the dialects' character counts.</implementationNotes>
</req>

### FR-TRNS-0076 Context jumps

<req id="FR-TRNS-0076" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0068, FR-TRNS-0070"
     implementation="Implemented">
  <title>Largest per-call context increases with the preceding result</title>
  <statement>Per session, extract SHALL list the top_n model calls with the largest increase in context per call (FR-TRNS-0068) over the previous call of the same thread, each with the call ref, the increase, the ref of the last tool result or injected input between the two calls in file order (none when a prompt comes after it), and the largest tool result between the two calls in file order (output characters, ref; the first on ties), labelled `heuristic`. A call after a compaction SHALL be compared with the first call after it, not across it. Where context per call is not recorded (copilot CLI, copilot VS Code per call, cursor) the list SHALL be reported not recorded (FR-TRNS-0070). Cut slots: refs step 6, items step 7. Context per call SHALL exclude advisor sub-calls (FR-TRNS-0068). Items SHALL be `diagnostics.context_jumps[] {ref, increase, prev_ref, cause_ref?, largest_result? {chars, ref}, method: heuristic}`, largest first, with the rest counted in `omitted_items.context_jumps`.</statement>
  <rationale>Points at the inputs that grew context most; the preceding result is a likely, not proven, cause. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0076.AC1" ears="event" when="a Claude call's context is 40,000 tokens above the previous call and a 30,000-character tool result sits between them" system="extract" shall="list that call with increase 40000 and the tool result's ref, labelled heuristic"/>
    <criteria id="FR-TRNS-0076.AC3" ears="event" when="a 90,000-character result comes before the earlier call and results of 500, 700 and 700 characters lie between the two calls" system="extract" shall="give largest_result 700 with the ref of the first 700-character result"/>
    <criteria id="FR-TRNS-0076.AC2" ears="event" when="agent is copilot" system="extract" shall="report context jumps not recorded"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/context-jumps.ts, engine/analyzer.ts, dialects/claude-facts.ts, dialects/codex-events.ts.</implementationNotes>
</req>

### FR-TRNS-0077 Time breakdown

<req id="FR-TRNS-0077" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0052, FR-TRNS-0069, FR-TRNS-0070"
     implementation="Implemented">
  <title>Wall time split into model, tool, waiting and unexplained</title>
  <statement>Per thread and per turn, extract SHALL split wall time into: `model` (from the input entry preceding a model call to the call's first response entry); `tool` (call to result, calls without a waiting role); `wait_subagents` (durations of calls with role `wait`, and gaps that end at a subagent or task notification); `wait_user` (from the wait anchor to the next prompt, whatever calls were left open, and durations of calls with role `ask_user`); `unexplained` (the rest). Intervals SHALL be taken in file order and overlaps counted once, in the priority model, tool, wait_subagents, wait_user. `active` SHALL be wall minus wait_user. Recorded durations SHALL be shown beside the derived ones where present (claude `thinkingDurationMs` [claude §6], codex `time_to_first_token_ms` and `duration_ms` [codex §6], copilot CLI `totalApiDurationMs` [copilot S1 §5], VS Code `result.timings` [copilot S4 §6]). Each gap (FR-TRNS-0069) SHALL carry what follows it: the next entry's role and the next model call's reasoning or thinking tokens or duration where recorded. Copilot VS Code SHALL report only request time and wait_user between requests; cursor SHALL report the breakdown not recorded [cursor §6]. Output: stats `active_time`, `wait_user_time`; thread rows and turn rows carry the breakdown. Cut slots: thread fields uncut; turn fields with turn rows; gap labels with gap lists (step 1). Stats SHALL be named `active_s` and `wait_user_s`; session `wait_user_s` SHALL be the main thread's wait_user (a subagent's wait before a prompt is `wait_parent_s` on its rows, FR-TRNS-0118), and `active_s` = `wall_s` − `wait_user_s`. The row field `time` SHALL be `{model_s, tool_s, wait_subagents_s, wait_user_s, unexplained_s, active_s, recorded?}`, with `recorded` keys claude `thinking_ms`, codex `ttft_ms`, `turn_ms`, copilot CLI `api_total_ms`, VS Code `request_total_ms`, `ttft_ms`. Time before a thread's first turn SHALL count in the thread row only; idle time after its last record that is not a session lifecycle record SHALL count as wait_user. The wait anchor SHALL be the last record before the prompt that is not a session lifecycle record; for codex it SHALL be the previous turn's last end record (`task_complete` or `turn_aborted`) when one was recorded since that turn started. Session lifecycle records SHALL be: copilot CLI `session.*` records, `system.message`, and hooks of type `sessionStart` or `sessionEnd`; codex `session_meta` and `thread_settings_applied`; claude none.</statement>
  <rationale>Separates time the user spent from time the harness spent, and latency from thinking. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0077.AC1" ears="event" when="a turn's final answer is followed 600 s later by the next prompt" system="extract" shall="add 600 s to wait_user and exclude it from active"/>
    <criteria id="FR-TRNS-0077.AC2" ears="event" when="a Codex wait_agent call lasts 120 s" system="extract" shall="add 120 s to wait_subagents"/>
    <criteria id="FR-TRNS-0077.AC3" ears="event" when="a 90 s gap is followed by a Claude call with thinkingDurationMs 80000" system="extract" shall="label the gap with the next call and its thinking duration"/>
    <criteria id="FR-TRNS-0077.AC4" ears="event" when="agent is cursor" system="extract" shall="report the time breakdown not recorded"/>
    <criteria id="FR-TRNS-0077.AC5" ears="event" when="a copilot CLI turn ends at 0 s, a preCompact hook runs at 45 s, session.compaction_complete is at 76 s and the next prompt at 1800 s" system="extract" shall="add 1755 s to wait_user (from the hook, the last record that is not a lifecycle record)"/>
    <criteria id="FR-TRNS-0077.AC6" ears="event" when="a codex turn is aborted at 10 s, work of that turn continues to a task_complete at 30 s and the next task_started is at 530 s" system="extract" shall="add 500 s to wait_user"/>
    <criteria id="FR-TRNS-0077.AC7" ears="event" when="a codex thread ends with a task_complete followed 5000 s later by thread_settings_applied" system="extract" shall="add the 5000 s to wait_user"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/time.ts (wait anchor, lifecycle), tables/codex.ts, tables/copilot.ts (`lifecycle`, `waitFromTurnEnd`), engine/collect.ts, engine/overview-stats.ts, output-types.ts.</implementationNotes>
</req>

### FR-TRNS-0078 Repetition signals

<req id="FR-TRNS-0078" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0052, FR-TRNS-0073, FR-TRNS-0080"
     implementation="Implemented">
  <title>Repeated calls, failure runs, rewrites and polling loops</title>
  <statement>Per session, extract SHALL list, each top_n with counts and refs: (a) identical calls repeated in a thread, keyed by normalized tool name plus input with whitespace collapsed, count at least 2; (b) runs of at least 2 consecutive failed calls (FR-TRNS-0073) in a thread, with length, tools and ref range; (c) files written or edited at least twice, with count and refs; (d) polling loops: runs of at least 2 consecutive calls with role `wait`, `sleep` or `status`, and a call with role `sleep` on its own (FR-TRNS-0116), with count, the timeout values found in their inputs (for example Codex `timeout_ms` [codex §7], Claude `Monitor` `timeout_ms` [claude §7], Bash `timeout`) and, where recorded, how many returned on timeout. Stats SHALL give `repeated_calls`, `failure_runs`, `rewritten_files`, `polling_calls`. Cut slots: refs step 6, items step 7. An `append` SHALL NOT count toward rewritten files (only write, create, edit); neither SHALL a shell-heuristic create (mkdir, touch, cp, mv) or a directory token (`.`, `..`, a path ending in a separator). A result that names files its call changed (Claude `bashEditDiff`) SHALL count with its call as one operation, at the call ref. The identical-call key SHALL be the tool plus the input as canonical JSON with whitespace collapsed (codex custom tools: the raw input), item-layer calls excluded. Output SHALL be `repeated_calls[] {tool, thread, count, first_ref, last_ref, refs, omitted}`, `failure_runs[] {thread, length, tools, first_ref, last_ref, refs}`, `rewritten_files[] {path, count, first_ref, last_ref, refs, omitted}`, `polling[] {thread, count, roles, timeouts_ms, timed_out?, first_ref, last_ref, refs}`. Timeouts SHALL come from input `timeout_ms` or `timeout` (claude, codex) and `block_until_ms` or `timeout_ms` (cursor); a timed-out return from claude `toolUseResult.timedOutAfterMs` or codex output `timed_out: true`. Where per-call failures are not recorded or recorded in part, `failure_runs` SHALL be absent. Each polling loop SHALL carry `tools` (calls per tool); diagnostics SHALL give `polling_by_tool` and `polling_by_thread`, the calls of every loop per tool and per thread alias whatever top_n keeps of the list. Shell-heuristic operations SHALL count toward rewritten files only as file operands of `>`, tee and `sed -i` (the FR-TRNS-0102 shell scope rule); curl or wget outputs and interpreter one-liner writes SHALL NOT.</statement>
  <rationale>Loops, retries and rewrites are the main rework signals; counts with refs let a caller dig the cases. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0078.AC1" ears="event" when="a thread calls Read with the same input 4 times" system="extract" shall="list one repeated-call item with count 4 and 4 refs"/>
    <criteria id="FR-TRNS-0078.AC2" ears="event" when="a file is edited 5 times" system="extract" shall="list it under rewritten files with count 5"/>
    <criteria id="FR-TRNS-0078.AC3" ears="event" when="a Codex thread calls wait_agent 6 times in a row with timeout_ms 30000" system="extract" shall="list one polling loop with count 6 and timeout 30000"/>
    <criteria id="FR-TRNS-0078.AC4" ears="event" when="a thread runs Bash sleep 5 then Monitor, and another thread runs Monitor twice" system="extract" shall="give polling_by_tool {Bash: 1, Monitor: 3} and polling_by_thread with 2 for each thread"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/codex-state.ts, dialects/codex-calls.ts, dialects/codex-items.ts (a FileChange item whose id is no call id repeats the oldest unanswered `apply_patch` call, so one edit counts once in rewritten files). Iteration 10: engine/diag/repetition.ts (countedShellOp).</implementationNotes>
</req>

### FR-TRNS-0079 Failure signatures

<req id="FR-TRNS-0079" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0073, FR-TRNS-0074"
     implementation="Implemented">
  <title>Failed calls grouped by signature; denials and hook blocks</title>
  <statement>Per session, extract SHALL group failed calls (FR-TRNS-0073) by signature = normalized tool name plus the first non-empty line of the error text, with digit runs replaced by `#`, paths by `<path>`, hex ids by `<id>`, cut to 120 characters, and list the top_n signatures with count, first ref and threads. Error text: claude `tool_result` content when `is_error` [claude §7]; codex output text or item error [codex §7]; copilot CLI `data.error` [copilot S1 §2]; VS Code `resultDetails` output [copilot S4 §7]; cursor `turn_ended.error` as a turn-level signature [cursor §2]. Facets SHALL add `permission_denial` (claude `toolDenialKind` and `permissionDecision` reject [claude §7]; copilot CLI `permission.completed` results that deny, value set unverified [copilot S1 §2]) and `hook_block` (claude `stop_hook_summary.preventedContinuation` and `hook_cancelled` [claude §9]); a format that does not record one SHALL report it not recorded. Cut slots: refs step 6, items step 7. The signature SHALL be `<tool>: <line>`, the line masked, whitespace collapsed and cut to 120 characters. A codex or cursor turn end with error text SHALL add a signature with tool `turn`; codex per-call error text SHALL be the call-layer output only. `permission_denial` and `hook_block` SHALL count by the blocked call's tool name; copilot CLI SHALL count `permission.completed` whose `result.kind` starts with `denied`. Items SHALL be `failure_signatures[] {signature, count, first_ref, last_ref, threads, threads_omitted?}`. Each signature item SHALL carry `hash` = the first 8 hex characters of the SHA-1 of its signature string `<tool>: <masked line>`. The codex error line SHALL be the first non-empty line of the call-layer output text, also when that line is the caption `Script failed`; a call that did not fail itself (caption `Script completed`) but ran failed items SHALL take the last non-empty output line of its first failed item, or `exit code N` (FR-TRNS-0117). A codex call whose `CommandExecution` items failed SHALL count as one failed call under that line, however many of its items failed, and its items SHALL add no failure of their own. A path to mask SHALL be a token that starts with a drive, `~/`, `./`, `../` or a separator and runs to whitespace, a colon or a quote, or a relative run of three or more segments, or a relative run ending in a file extension. Turn-level signatures SHALL be listed in `turn_failure_signatures` (FR-TRNS-0109), not in `failure_signatures`.</statement>
  <rationale>Grouping turns many failures into a few causes; masking keeps one cause from splitting by path or number. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0079.AC1" ears="event" when="3 Bash calls fail with `ls: /tmp/a1: No such file`, `/tmp/b2` and `/tmp/c3`" system="extract" shall="list one signature with count 3"/>
    <criteria id="FR-TRNS-0079.AC2" ears="event" when="a Claude tool result carries toolDenialKind" system="extract" shall="count it in the permission_denial facet"/>
    <criteria id="FR-TRNS-0079.AC3" ears="event" when="a signature reads `Bash: Exit code #`" system="extract" shall="give hash 41fdf9d8"/>
    <criteria id="FR-TRNS-0079.AC4" ears="event" when="two CommandExecution items fail inside one exec call whose output reads `Script failed`, `Output:`, `Script error:`, `zsh:1: command not found: ffmpeg`" system="extract" shall="list one signature `exec: Script failed` with count 1"/>
    <criteria id="FR-TRNS-0079.AC5" ears="event" when="a Claude tool result fails with `This agent is isolated in /w/a/b, use it`" system="extract" shall="give the signature `Bash: This agent is isolated in &lt;path&gt; use it`"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/signatures.ts, engine/stats.ts, dialects/claude-facts.ts, dialects/claude-attach.ts, dialects/copilot-cli-facts.ts, dialects/codex-events.ts; engine/diagnostics-shape.ts (hash). Iteration 10: dialects/codex-content.ts (errorLine = first non-empty line), engine/diag/signatures.ts (one failure per call; path mask).</implementationNotes>
</req>

### FR-TRNS-0084 Human intervention events

<req id="FR-TRNS-0084" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0052, FR-TRNS-0066, FR-TRNS-0070"
     implementation="Implemented">
  <title>Interrupts, rejected calls, questions and mid-turn messages</title>
  <statement>Per session, extract SHALL list human-intervention events (top_n, with thread, turn and ref) and count them in stats and in an `intervention_kind` facet: `interrupt` (claude `interruptedMessageId` [claude §2]; codex `turn_aborted` reason interrupted [codex §4]; copilot CLI `abort` reason user_initiated [copilot S1 §2]; VS Code `isCanceled` [copilot S4 §4]; cursor `turn_ended` error text starting `User aborted`, text-heuristic [cursor §2]); `rejected_call` (claude `permissionDecision` reject by the user [claude §7]; VS Code tool parts without `isConfirmed`, denied or pending, unverified [copilot S4 §7]); `user_question` (calls with role `ask_user`, each marked answered when a non-error result exists); `mid_turn_message` (a user prompt recorded while a turn is running: claude queued prompts [claude §3/4]; cursor consecutive user records [cursor §4]; labelled heuristic). A kind a format does not record SHALL be reported not recorded. Cut slots: refs step 6, items step 7. `diagnostics.event_refs` SHALL give `{count, first_ref, last_ref}` over the area for each kind `interrupt`, `rejected_call`, `mid_turn_message`, `failed_call`, `skill_load`, `spawn`, never cut by `top_n`: `skill_load` and `spawn` always, `failed_call` when per-call failures are recorded, the others when the format records them (`{count: 0}` when none). Stats `interventions` SHALL list every recorded kind (0 when none) plus `user_question` when the table has an `ask_user` role. Items SHALL be `interventions[] {kind, thread, turn?, ref, answered?, method}`, first `top_n` in file order. claude SHALL also take `interrupt` from the text `[Request interrupted by user` (text-heuristic), `rejected_call` from `toolDenialKind` `user-rejected` or a `permissionDecision` reject whose source starts with `user`, and `mid_turn_message` from queued attachments with `humanTurn` true or `commandMode` prompt.</statement>
  <rationale>Each intervention marks harness behaviour a human had to correct or confirm. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0084.AC1" ears="event" when="a Codex turn ends with turn_aborted reason interrupted" system="extract" shall="list one interrupt event with that ref"/>
    <criteria id="FR-TRNS-0084.AC2" ears="event" when="a Claude AskUserQuestion call has a result" system="extract" shall="list one user_question event marked answered"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/copilot-cli-facts.ts (an `abort` is an interrupt only with reason `user_initiated`; any abort still ends the turn as aborted).</implementationNotes>
</req>

### FR-TRNS-0085 Delegation metrics

<req id="FR-TRNS-0085" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0050, FR-TRNS-0061, FR-TRNS-0077"
     implementation="Implemented">
  <title>Spawn efficiency, subtree totals and cross-thread reads</title>
  <statement>extract SHALL give, per spawn, a row: child alias, prompt words of the spawn input, fork or context mode where recorded (codex `fork_context`, `fork_turns` [codex §7]; claude fork agents [claude §1]; otherwise not recorded), child first-call input, cached and cache-write tokens and its context (FR-TRNS-0068), and child re-reads: files the child read that its parent read before the spawn ref, with count and first refs. Each thread row SHALL add subtree totals over the thread and all its descendants: tokens by class, model calls, tool calls, active time (FR-TRNS-0077). Per session, extract SHALL list files read in the native scope (FR-TRNS-0102) by more than one thread (path, threads, native reads; top_n with refs); a shell-heuristic or format read SHALL NOT make a file cross-thread. Cut slots: spawn rows step 4; subtree totals uncut; cross-thread list refs step 6, items step 7. Each spawn row SHALL carry `parent_tokens_before`: the parent thread's cumulative tokens by class and per model up to and including the model call that issued the spawn, so a consumer can split the parent's cost into the segments between spawns; the segment after the last spawn is the parent total minus the last row's value. There SHALL be one row per spawn call, linked or not: `spawn_rows[] {ref, child, prompt_words?, mode?, first_call? {input, cache_read}, rereads {count, first_ref?, refs?}, parent_tokens_before?}`. `mode` SHALL be `fork` for a claude fork spawn and, for codex, the `fork_turns` value, else `fork_context` when that is true. `parent_tokens_before` SHALL be a per-model token list of the parent before the spawn. Thread rows SHALL carry `subtree {tokens?, model_calls?, tool_calls, active_s?}`; `cross_thread_reads[] {path, threads, threads_omitted?, reads, first_ref, last_ref, refs, omitted}` SHALL be ordered by thread count, then reads. A child linked only through its sidecar (claude meta.json `toolUseId`, FR-TRNS-0050) SHALL fill the spawn row of that call. When spawn rows stay without a child while the sidecar switch is off and a thread is unlinked, an `unlinked_thread` warning SHALL name the switch, the row count and the first row ref.</statement>
  <rationale>Shows what delegation cost and where children repeat their parent's reading. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0085.AC1" ears="event" when="a child reads 5 files its parent read before spawning it" system="extract" shall="report 5 re-reads on that spawn row"/>
    <criteria id="FR-TRNS-0085.AC2" ears="event" when="main spawns s1 which spawns s2" system="extract" shall="include s2's tokens in s1's and main's subtree totals"/>
    <criteria id="FR-TRNS-0085.AC3" ears="event" when="a file is read by main and two subagents" system="extract" shall="list it with 3 threads"/>
    <criteria id="FR-TRNS-0085.AC4" ears="event" when="an Agent call is rejected (its result names no agentId) and the child meta.json names the call in toolUseId" system="extract" shall="give the spawn row the child and its first call with include_subagent_meta, and without it a warning naming --include-subagent-meta"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/delegation.ts, engine/analyzer.ts, engine/diagnostics-shape.ts, engine/overview.ts:threadRow; engine/analyzer.ts (first call cache_write, context).</implementationNotes>
</req>

### FR-TRNS-0086 Task ledger

<req id="FR-TRNS-0086" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0052"
     implementation="Implemented">
  <title>Todo and plan items over time</title>
  <statement>Per thread, extract SHALL replay calls with role `plan` into a ledger: items created, completed, and open at the thread's end, with the status changes as a timeline (item, status, ref; top_n per thread). Snapshot-style tools (whole list per call, for example `TodoWrite`, `update_plan`, `manage_todo_list`) SHALL be diffed call to call; event-style tools (for example `TaskCreate`, `TaskUpdate`) SHALL be replayed per event. Stats SHALL give `ledger_items`, `ledger_completed`, `ledger_open_at_end`. Cut slots: timelines step 2 (to per-thread counts). `completed` SHALL count moves into status completed, complete or done (an item first seen completed counts); `open_at_end` SHALL exclude completed and dropped items (deleted, cancelled, canceled); snapshot items SHALL be keyed by id, else by text cut to 120 characters. Output SHALL be `diagnostics.ledger[alias] = {created, completed, open_at_end, timeline?}`, the timeline replaced by `events` (status-change count) at cut step 2. A `todos` value given as a JSON string of the list, and `merge` given as the string `true` or `false` (cursor), SHALL be read like the list and the boolean. Each ledger row SHALL add `items_at_end` and `completed_at_end` (the list after the thread's last plan call in the area, dropped items left out), `updates` (plan calls in the area) and `last_ref` (the last of them).</statement>
  <rationale>Shows whether the agent kept its task list and what it left open. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0086.AC1" ears="event" when="a thread's last TodoWrite lists 5 items, 3 completed" system="extract" shall="report 5 items, 3 completed and 2 open at end"/>
    <criteria id="FR-TRNS-0086.AC2" ears="event" when="a thread makes no plan-role call" system="extract" shall="omit its ledger"/>
    <criteria id="FR-TRNS-0086.AC3" ears="event" when="a Cursor thread makes 5 TodoWrite calls whose todos are JSON strings and the last lists 7 items, none completed" system="extract" shall="report updates 5, items_at_end 7, completed_at_end 0, open_at_end 7 and last_ref at the fifth call"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/ledger.ts, dialects/claude-facts.ts, dialects/codex-calls.ts, dialects/copilot-shared.ts, dialects/cursor-content.ts. Iteration 10: dialects/cursor-content.ts (todoItems), dialects/cursor-facts.ts (merge), engine/diag/ledger.ts.</implementationNotes>
</req>

### FR-TRNS-0087 Instruction-load timeline

<req id="FR-TRNS-0087" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0075, FR-TRNS-0082, FR-TRNS-0083"
     implementation="Implemented">
  <title>Instructions loaded per thread, when and at what size</title>
  <statement>Per thread, extract SHALL list instruction loads in file order, each with kind, name or path, turn, ref and characters: `skill` and `rule` (FR-TRNS-0082); `agent_definition` (codex `multi_agent_role` developer messages [codex §8]; elsewhere not recorded); `hook_context` (claude `hook_additional_context` [claude §8]; VS Code hook parts with `systemMessage` [copilot S4 §9]; copilot CLI `hook.end` output [copilot S1 §9]; codex and cursor not recorded [codex §9, cursor §9]); and reads of paths whose `path_classes` item has `instruction` true, with the class as kind. It SHALL list duplicates (same kind and name loaded more than once in a thread, with count and refs) and the threads with no `hook_context` load where the format records hook context. Cut slots: timelines step 2 (to per-thread counts by kind); duplicates and no-context lists refs step 6, items step 7. Output SHALL be `diagnostics.instructions[alias] = {load_counts, duplicates, loads?, omitted_loads?}`, `loads` holding at most 500 per thread and dropped at cut step 2. Thread rows SHALL carry `hook_context` (boolean) and the session `no_hook_context`, both only where the format records hook context. In `event_refs`, `skill_load` SHALL be the only instruction-load kind. A load's characters SHALL come from the format, else the loading call's result, else 0; the codex `agent_definition` name SHALL be `multi_agent_role`. Loads SHALL be native only: a shell-heuristic read of an instruction file SHALL NOT be a load and SHALL be counted per thread in `shell_reads`. One format record that names several rule files (a Claude `instructions` attachment) SHALL be one rule load, its characters summed. Each thread SHALL carry `loads_total`, the sum of `load_counts`. A copilot CLI `hook.end` SHALL be a `hook_context` load only when its output is a non-empty string or carries a non-empty `additionalContext`.</statement>
  <rationale>Shows which instructions each thread actually received, in what order and at what size, and which threads received none. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0087.AC1" ears="event" when="a subagent loads skill x twice" system="extract" shall="list skill x under duplicates with count 2"/>
    <criteria id="FR-TRNS-0087.AC2" ears="event" when="a Claude subagent thread has no hook_additional_context record" system="extract" shall="list it among threads with no hook context"/>
    <criteria id="FR-TRNS-0087.AC3" ears="event" when="path_classes marks `**/workflows/**` as instruction class workflow and a thread reads workflows/a.md" system="extract" shall="list a workflow load with its characters"/>
    <criteria id="FR-TRNS-0087.AC4" ears="event" when="a Claude instructions attachment names CLAUDE.md and AGENTS.md and a Bash call runs cat skills/x/SKILL.md" system="extract" shall="list one rule load with both files' characters, give loads_total 1 and shell_reads 1"/>
    <criteria id="FR-TRNS-0087.AC5" ears="event" when="a copilot CLI hook.end output holds a permission decision and no additionalContext" system="extract" shall="list no hook_context load for it"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/instructions.ts, engine/diag/index.ts, engine/diagnostics-shape.ts (under the default table a skill or rule file read is one load; per-thread `duplicates` and `no_hook_context` are the first top_n, the rest counted in `diagnostics.omitted_items` as `instruction_duplicates` and `no_hook_context`).</implementationNotes>
</req>

### FR-TRNS-0088 Outcome

<req id="FR-TRNS-0088" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0033, FR-TRNS-0080"
     implementation="Implemented">
  <title>Net files changed and final message per thread</title>
  <statement>Per session, extract SHALL replay file ops in order into a net set (last op wins): `created` (first op creates or writes a path not read or edited before), `modified`, `deleted`; a move deletes its source and creates its target. Each path SHALL carry its method(s) and last ref; the list is top_n with an omitted count, and stats SHALL give `files_created`, `files_modified`, `files_deleted`. Each thread row SHALL carry the descriptor (FR-TRNS-0033) and ref of its last assistant text message. Cut slots: file list refs step 6, items step 7; thread fields uncut. A `copy` SHALL count as a read of its source, and a cp or mv target SHALL arrive as `create`. Output SHALL be `diagnostics.outcome {files [{path, state, methods, ref?}], omitted}` in first-change order, `ref` removed at cut step 6; thread rows SHALL carry `last_text {descriptor, ref}`.</statement>
  <rationale>States what the session produced, which a reviewer otherwise rebuilds from many edits. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0088.AC1" ears="event" when="a file is written, edited twice, then deleted" system="extract" shall="report it deleted"/>
    <criteria id="FR-TRNS-0088.AC2" ears="event" when="a thread's last assistant text is at s1:88" system="extract" shall="carry its descriptor and ref s1:88 on the thread row"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/outcome.ts (`append` makes a path modified); one codex edit no longer merges call and item methods (see FR-TRNS-0078).</implementationNotes>
</req>

### FR-TRNS-0089 Cache reuse

<req id="FR-TRNS-0089" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0068"
     implementation="Implemented">
  <title>Per-call cache-read share and cache drops</title>
  <statement>For each model call with recorded cache data (claude, codex [claude §5, codex §5]), the engine SHALL compute the cache-read share = cache_read ÷ (input + cache_read + cache_write). Thread rows SHALL carry the mean share; per session, extract SHALL list the top_n calls whose cache_read fell below the previous call of the same thread, with both refs, the drop, and a model change or compaction between them when one occurred. Other agents SHALL report cache reuse not recorded. Cut slots: refs step 6, items step 7. For a claude call with several own requests, share and drops SHALL use the last own request, advisor sub-calls excluded. Thread rows SHALL carry `cache_read_share`, the mean over in-area calls to 4 decimals. Drops SHALL be `cache_drops[] {ref, prev_ref, drop, cause?: model_change|compaction}`, model change winning when both occurred, the rest counted in `omitted_items.cache_drops`. Per session, diagnostics SHALL give `cache_share {calls, mean}`: the in-area calls with a share and the mean of their shares over every thread, to 4 decimals.</statement>
  <rationale>A cache drop re-bills context as uncached input; refs point at where it happened. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0089.AC1" ears="event" when="a Claude call reads 900 cached tokens of 1,000 total input" system="the engine" shall="compute share 0.9"/>
    <criteria id="FR-TRNS-0089.AC2" ears="event" when="cache_read falls from 200,000 to 10,000 after a model change" system="extract" shall="list the drop with both refs and the model change"/>
    <criteria id="FR-TRNS-0089.AC3" ears="event" when="two threads hold three calls with shares 0.9, 0.8 and 1.0" system="extract" shall="give diagnostics cache_share calls 3 and mean 0.9"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/cache.ts, dialects/claude-facts.ts.</implementationNotes>
</req>

## Artifacts, Skills, Hooks

### FR-TRNS-0080 Artifact detection and method

<req id="FR-TRNS-0080" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0081"
     implementation="Implemented">
  <title>Artifacts found from tools, patches, hints and shell commands</title>
  <statement>The engine SHALL detect file paths, URLs and search queries touched by an entry from: native tool inputs (method `native`); patch headers in apply-patch inputs (method `patch`); hints the format provides, namely Claude `bashEditDiff.changedFiles`, Codex `parsed_cmd` and `FileChange.changes`, Copilot `shellToolInfo.possiblePaths` and `hasWriteFileRedirection` (method `format`) [claude §7, codex §7, copilot S1 §7]; and shell command parsing (method `shell-heuristic`, FR-TRNS-0081). For codex, operations run inside code-mode `exec` appear only as `item_completed` items (CommandExecution, FileChange, McpToolCall, WebSearch) [codex §2, §7; oracle-qa]; those items SHALL be artifact sources, and an item and a direct call for one operation SHALL both be listed, each with its layer. Each artifact SHALL carry its method; one artifact found by several methods SHALL list each. URLs SHALL be recorded and never fetched. Hints SHALL map: Claude `bashEditDiff.changedFiles` → edit; codex `parsed_cmd` read, search, list_files → read, search, list; codex `FileChange` add → create, delete → delete, else edit, `move_path` → move plus create; Copilot `possiblePaths` → write when `hasWriteFileRedirection`, else read. Patch headers SHALL map Add File → create, Update File → edit, Delete File → delete, Move to → move plus create. An item that repeats a direct call SHALL add only the artifacts the call lacked. In addition, the engine SHALL sweep every string field of each entry that holds a tool call or a tool result with regular expressions for path-like tokens (absolute, `~/`, `./`, `../`, relative with a `/` and an extension, known file names), URLs (http, https, file, git@) and, for search tools, the query; each result SHALL be a candidate artifact with method `regex-heuristic` and source `input` (under an input-like key: input, arguments, args, params, command, script, code, patch) or `output`, listed once per entry. Candidates SHALL be reported apart (`aggregates.candidates`, `stats.candidates`, facet `method` value `regex-heuristic`) and SHALL NOT be added to any exact file, web, tool, native, format, patch or shell-heuristic count. A token holding an unresolved shell variable SHALL be left out. The regex sweep SHALL read only strings under input-like keys (source input) and, on a result entry, under result-like keys (content, output, result, stdout, stderr, toolUseResult, aggregated_output, resultDetails, error, text; source output), never record envelope fields; it SHALL drop device files and interpreter launchers (`/dev/null`, `/dev/stdout`, `/dev/stderr`, `/dev/stdin`, `/dev/tty`, `/usr/bin/env`, `/bin/sh`, `/bin/bash`, `/bin/zsh`) and SHALL skip encoded binary (a string of 256 or more base64 characters, or a base64 data URI). Distinct candidates past the per-scope cap SHALL be counted once each in `candidates_untracked`.</statement>
  <rationale>User: AI reads and writes through scripts and shells, so heuristics are needed. Inferred: the method label, so the consumer can tell exact from heuristic (the consumer skill warns that regex read lists undercount), and the Codex item layer. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0080.AC1" ears="event" when="a Claude Bash result lists a file in bashEditDiff.changedFiles" system="the engine" shall="report an edit of that file with method format"/>
    <criteria id="FR-TRNS-0080.AC2" ears="event" when="a Codex apply_patch input holds an Update File header for src/a.ts" system="the engine" shall="report an edit of src/a.ts with method patch"/>
    <criteria id="FR-TRNS-0080.AC3" ears="event" when="a command contains a curl URL" system="the transcript command" shall="record the URL and open no network connection"/>
    <criteria id="FR-TRNS-0080.AC4" ears="event" when="a python script body in a Bash input names /tmp/w/a.txt" system="the engine" shall="report a candidate file /tmp/w/a.txt with method regex-heuristic and source input, and leave the exact file counts unchanged"/>
    <criteria id="FR-TRNS-0080.AC5" ears="event" when="a Claude tool result record has cwd /w/repo and content naming /w/repo/a.ts" system="extract" shall="list /w/repo/a.ts as an output candidate and not /w/repo"/>
  </acceptance>
  <implementationNotes>Implemented: heuristics/artifacts.ts, heuristics/candidates.ts (regex sweep), engine/aggregates.ts, engine/collect.ts, dialects/claude-facts.ts, dialects/codex-items.ts, dialects/copilot-shared.ts, engine/analyzer.ts; heuristics/candidates.ts, engine/aggregates.ts (distinct untracked).</implementationNotes>
</req>

### FR-TRNS-0081 Shell heuristics

<req id="FR-TRNS-0081" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     implementation="Implemented">
  <title>Shell command parsing for artifacts</title>
  <statement>For every shell command input (Claude Bash `command`, Codex `exec_command` `cmd`, Copilot `bash` `command`, VS Code terminal `commandLine.original`, Cursor Shell `command`) [claude §7, codex §7, copilot S1 §2, S4 §7, cursor §7], the engine SHALL split the command at pipes, `;`, `&&`, `||` and heredoc bodies and SHALL detect: reads (cat, head, tail, nl, `sed` without `-i`); searches and listings (rg, grep, find, ls path arguments); writes (`>`, `>>`, tee); edits (`sed -i`); copy, move, delete, create (cp, mv, rm, mkdir); files opened by python or node one-liners; URLs (curl, wget, any `http(s)://` token); git operations, recorded as `git <subcommand>` with their path arguments. Codex code-mode `exec` input is JavaScript and SHALL NOT be shell-parsed; the shell string of a Codex `CommandExecution` item that repeats no direct `exec_command` call (the last element of its `command` argv) SHALL be parsed instead, at the item layer. An unparseable command SHALL yield no artifacts and no warning. `>>`, `&>>` and `tee -a` SHALL give op `append`, and `<` a read. `append` SHALL count in `stats.all_methods.file_writes`, `distinct_files` and the file-op facets, not in rewritten files, the shell file scope (FR-TRNS-0102, listed in `shell.by_source` only) or outcome. Verbs SHALL be data: reads cat, head, tail, nl, less, more, bat, tac, wc, sed, awk (`sed -i` = edit); searches rg, grep, egrep, fgrep, ag, ack, find (patterns as `query` artifacts, `rg --files` = list); listings ls, tree; cp → copy, mv → move (destination = create); rm, rmdir, unlink → delete; mkdir, touch → create; curl or wget output → write. Commands SHALL also split at `|&`, `&` and newlines; `bash|sh|zsh -c` strings SHALL be parsed again up to depth 3; wrappers (sudo, env, time, timeout) SHALL be skipped; paths with an unresolved `$var` and null devices SHALL be ignored. Git paths SHALL take the op of the subcommand (rm delete, mv move, restore or checkout write, diff, log, show, blame read; others none). Each shell-heuristic file artifact SHALL carry `via`, its source: the verb, `sed -i`, `tee -a` or the redirect (`>`, `>>`, `<`).</statement>
  <rationale>Codex has no read tool and only about 22% of exec calls carry `parsed_cmd` [codex §7]; this user's Claude sessions search via Bash, not Grep [claude §7]. The verb list is data the test loop may extend. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0081.AC1" ears="event" when="a command is `sed -n 1,80p docs/A.md | head`" system="the engine" shall="report a read of docs/A.md with method shell-heuristic"/>
    <criteria id="FR-TRNS-0081.AC2" ears="event" when="a command is `echo x &gt;&gt; out.log`" system="the engine" shall="report an append of out.log"/>
    <criteria id="FR-TRNS-0081.AC3" ears="event" when="a command is `git add src/a.ts`" system="the engine" shall="record git add with path src/a.ts"/>
  </acceptance>
  <implementationNotes>Implemented: heuristics/shell.ts, tables/shell.ts.</implementationNotes>
</req>

### FR-TRNS-0082 Skills and rules

<req id="FR-TRNS-0082" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0080"
     implementation="ToBeModified">
  <title>Skills and rules detected per agent</title>
  <statement>The engine SHALL report skills as loaded or available, and rules or instructions, with refs and method. Loaded: claude `Skill` tool calls and injected skill bodies [claude §8]; codex user messages tagged `skill` [codex §8]; copilot CLI `skill` tool calls [copilot S1 §8]; copilot VS Code prompt-file parts [copilot S4 §8]; cursor `<manually_attached_skills>` wrappers [cursor §8]; for every agent, a read of a file named `SKILL.md`. Available: claude `skill_listing`, codex developer `skills_instructions` and `world_state` skills [claude §8, codex §8]. Rules and instructions: claude `instructions` and `nested_memory` attachments; codex `world_state.state.agents_md`; VS Code `variableData.variables[]` instruction files and `modeInfo`; for every agent, a read of `AGENTS.md`, `CLAUDE.md`, `*.instructions.md`, `copilot-instructions.md` or a file under a `rules` folder. Copilot CLI `skill.invoked` events SHALL be loaded skills, and a Skill call with no body or result SHALL still count as loaded. VS Code `promptText` variables SHALL be instruction loads. Skill and rule artifacts SHALL come only from reads of the file, the skill name being the folder that holds `SKILL.md`.</statement>
  <rationale>User: extract outputs skills and rules. Inferred: loaded vs available (the consumer cares what was loaded); file-name patterns, needed because Codex and Cursor have no skill tool [codex §8, cursor §8]. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0082.AC1" ears="event" when="a Codex exec_command runs `cat skills/x/SKILL.md`" system="extract" shall="list skill x as loaded with method shell-heuristic"/>
    <criteria id="FR-TRNS-0082.AC2" ears="event" when="a Claude skill_listing names 40 skills and one Skill call names coding" system="extract" shall="report 40 available and coding as loaded"/>
  </acceptance>
  <implementationNotes>ToBeModified: VS Code `modeInfo` is not read; VS Code prompt-file variables are recorded as rules, not loaded skills. Files: dialects/claude-attach.ts, dialects/claude-facts.ts, dialects/claude.ts, dialects/codex-calls.ts, dialects/codex-events.ts, dialects/copilot-cli-facts.ts, dialects/copilot-vscode-facts.ts, dialects/cursor-content.ts, heuristics/artifacts.ts.</implementationNotes>
</req>

### FR-TRNS-0083 Hooks

<req id="FR-TRNS-0083" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0070"
     implementation="Implemented">
  <title>Hook runs detected per agent</title>
  <statement>The engine SHALL report hook runs (event, name, success or failure, duration where recorded) from: claude `hook_success`, `async_hook_response`, `hook_additional_context`, `hook_cancelled` attachments and `stop_hook_summary` system records; a `hook_additional_context` attachment that pairs with a `hook_success` of the same run SHALL add to that run and SHALL NOT count as a second run, and an unpaired one SHALL count as one run with its outcome not recorded [claude §9; oracle-qa: PostToolUse and SubagentStart arrive as `async_hook_response`]; copilot CLI `hook.start`/`hook.end` pairs by `hookInvocationId` [copilot S1 §9]; copilot VS Code response parts of kind `hook` [copilot S4 §9]. For codex and cursor, hook runs SHALL be reported not recorded (FR-TRNS-0070) [codex §9, cursor §9]; a Codex `HookPrompt` item SHALL be listed when present. claude: hook outcome SHALL come from `exitCode` (0 = success); `hook_cancelled`, and `stop_hook_summary` with `preventedContinuation`, SHALL be failures with a hook block; `stop_hook_summary` SHALL be event `Stop`, failed when `hookErrors` is non-empty. copilot CLI hook duration SHALL be `hook.end` time minus `hook.start` time, and hook output a `hook_context` load. VS Code hook parts SHALL carry their `hookType` with no outcome.</statement>
  <rationale>User: extract outputs hooks. Only three of five stores record hook runs. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0083.AC1" ears="event" when="a Copilot CLI hook.end has success false" system="extract" shall="count one failure for that hook type"/>
    <criteria id="FR-TRNS-0083.AC2" ears="event" when="Claude PostToolUse hooks appear only as async_hook_response attachments" system="extract" shall="count them as PostToolUse runs"/>
  </acceptance>
  <implementationNotes>Implemented: engine/overview-agg.ts (hooks are listed when the table records them or the session holds hook items; Codex HookPrompt is listed while hook runs stay not recorded).</implementationNotes>
</req>

## dig

### FR-TRNS-0090 dig inputs

<req id="FR-TRNS-0090" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0092"
     implementation="Implemented">
  <title>dig takes session, agent, area and level</title>
  <statement>dig SHALL accept `path`, `agent`, `area` (required, FR-TRNS-0092) and `level`, one of `truncated` or `full`, default `truncated`. On the CLI, dig SHALL take `area` as its third positional.</statement>
  <rationale>User: dig inputs session id, agent, area (list of ranges of entries from extract), level (truncated, full). Inferred: default truncated. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0090.AC1" ears="event" when="dig is called without level" system="dig" shall="render at truncated"/>
    <criteria id="FR-TRNS-0090.AC2" ears="unwanted" if="dig is called without area" system="the transcript command" shall="reject the input as missing a required field with help attached"/>
  </acceptance>
  <implementationNotes>Implemented: params.ts, index.ts:checkInput, dig.ts.</implementationNotes>
</req>

### FR-TRNS-0091 dig output and budget

<req id="FR-TRNS-0091" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0039, FR-TRNS-0090"
     implementation="Implemented">
  <title>dig returns rendered entries within a budget</title>
  <statement>dig SHALL return the entries of the area in area-item order, physical order within each item, each with ref, type, enrichment and its fields after the level's exclude list and large-field rules, plus `warnings`. Output SHALL stop between entries before `budget_bytes` (default 28000) would be exceeded; the first entry SHALL always be returned and no field SHALL be cut beyond the level's rules. A first entry that alone exceeds `budget_bytes` at any level SHALL be paged: entry part `part` (default 1) carries `part` = `{n, of}` and a `record` that maps leaf paths to values in document order, a string too long for one part split into slices whose key names the character range; the parts SHALL depend only on the entry, the level options and `budget_bytes`, so a call with the same options and `next` with `next_part` continues; while parts remain, `next` SHALL name the area from that entry and `next_part` the following part; the last part SHALL set `next` to the following entry. A `part` past the last SHALL return the last part with an `anomaly` warning. A position that is not the file line (codex ordinal, VS Code request index) SHALL add `file_line` = `<file name>:L<1-based line>` to the entry. When output stops early, the result SHALL carry `next`: the area that continues from the first entry not returned. The dig result SHALL be `{entries, omitted, missing, next?, next_part?, warnings}`, each entry `{ref, type, role?, pair?, tool?, artifacts?, copied?, copied_unowned?, persisted_output?, part?, record}`. An entry the second pass cannot re-read SHALL be left out with one `anomaly` warning.</statement>
  <rationale>Full means no truncation (user-given), so the budget can only cut between entries; an entry over the budget is paged, not cut (user: "We still don't cut, but instead we allow to paginate"). Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0091.AC1" ears="event" when="area main:1-500 renders to 120 KB at truncated" system="dig" shall="return entries up to the budget and next starting at the first entry left out"/>
    <criteria id="FR-TRNS-0091.AC2" ears="event" when="one entry alone renders to 80 KB at full with budget_bytes 28000" system="dig" shall="return part 1 of 3 or more parts with next naming that entry and next_part 2; the calls with part 2 to the last return every character of the entry, and the last sets next to the following entry"/>
    <criteria id="FR-TRNS-0091.AC3" ears="event" when="truncate_words and large_chars are large enough that the first entry at level truncated is 60 KB" system="dig" shall="return part 1 at or under 28,000 bytes"/>
  </acceptance>
  <implementationNotes>Implemented: engine/dig-emit.ts, engine/dig-index.ts, engine/area.ts:nextArea, dig.ts; engine/dig-emit.ts (entry parts, file_line), engine/entry-parts.ts.</implementationNotes>
</req>

### FR-TRNS-0092 Area grammar

<req id="FR-TRNS-0092" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0040, FR-CLI-0005"
     implementation="Implemented">
  <title>Area lists of threads, refs and ranges</title>
  <statement>`area` SHALL be a list of items, comma- or space-separated on the CLI and a string or string array on MCP. An item SHALL be `<alias>` (whole thread), `<alias>:<pos>`, or `<alias>:<pos>-<pos>`, a range that holds every entry of that alias physically from the first position to the second, inclusive. A range SHALL return only entries of its own alias: where subagent entries share a file with their parent (copilot), `main:100-140` SHALL NOT return subagent entries on those lines. Overlapping items SHALL yield each entry once, in item order. An unknown alias, malformed item, or range whose start lies after its end SHALL return `invalid_area` naming the item; a well-formed position with no entry SHALL be listed in a `missing` field, not an error. An alias SHALL be `main` or `s` followed by 8, 16 or 64 lowercase hex characters; any other form SHALL be `invalid_area`. A range end that no entry holds SHALL be listed under `missing`. A range whose ends cannot be ordered by position SHALL be checked by the physical order of its end entries after the read, giving `invalid_area` when reversed.</statement>
  <rationale>Ranges come straight from extract refs, so one grammar serves dig, lookup and extract. Physical order handles every position form of FR-TRNS-0042. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0092.AC1" ears="event" when="area is `main:100-140,s01e9dd6b:1-30,s4f1c2a9b`" system="dig" shall="return main entries 100 to 140, entries 1 to 30 of the second alias and all of the third"/>
    <criteria id="FR-TRNS-0092.AC2" ears="unwanted" if="area names an alias the session lacks" system="dig" shall="return invalid_area naming it"/>
    <criteria id="FR-TRNS-0092.AC3" ears="event" when="area is `main:99999` beyond the last line" system="dig" shall="return no entry and list main:99999 under missing"/>
    <criteria id="FR-TRNS-0092.AC4" ears="unwanted" if="area is `main:40-10`" system="dig" shall="return invalid_area"/>
    <criteria id="FR-TRNS-0092.AC5" ears="event" when="area is `main:f1l1-3` on a Codex thread" system="dig" shall="return the record at f1l1 and ordinals 0 to 3"/>
    <criteria id="FR-TRNS-0092.AC6" ears="event" when="a Copilot CLI subagent has entries on lines 110 to 120 and area is `main:100-140`" system="dig" shall="return no subagent entry"/>
  </acceptance>
  <implementationNotes>Implemented: engine/area.ts, engine/area-match.ts, engine/area-scope.ts, engine/positions.ts, params.ts.</implementationNotes>
</req>

## lookup

### FR-TRNS-0095 lookup

<req id="FR-TRNS-0095" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="FR-TRNS-0040, FR-TRNS-0096"
     implementation="Implemented">
  <title>Search inside one session</title>
  <statement>lookup SHALL accept `path`, `agent` and `query`, search the entries of that one session, and return the refs of the matching entries. It SHALL NOT search other sessions.</statement>
  <rationale>User: "lookup = search inside one session".</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0095.AC1" ears="event" when="query occurs in entries main:12 and s01e9dd6b:40" system="lookup" shall="return both refs"/>
    <criteria id="FR-TRNS-0095.AC2" ears="event" when="query occurs only in another session" system="lookup" shall="return zero matches"/>
  </acceptance>
  <implementationNotes>Implemented: lookup.ts, params.ts.</implementationNotes>
</req>

### FR-TRNS-0096 lookup matching

<req id="FR-TRNS-0096" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0031, FR-TRNS-0092"
     implementation="Implemented">
  <title>lookup match rules, filters and caps</title>
  <statement>lookup SHALL match `query` as case-insensitive text, or as a regular expression when `regex` is true, against the full value of every string of every entry left after the `truncated` exclude list (with `exclude_add`/`exclude_remove` applied), opaque values (FR-TRNS-0035) excepted. Field paths the agent's table marks as instruction text (system prompts, base instructions, hook-injected context) SHALL be searched even when the `truncated` exclude list omits them. Optional `area`, `kind` (record type), `tool` (normalized tool name) and `role` (entry role or call role, FR-TRNS-0052) SHALL narrow the entries searched. The result SHALL give the total match count and up to `max_matches` matches (default 50), each with ref, type, field path and a snippet of at most `truncate_words` words around the match. A copied entry SHALL match once, under its owning ref. Errors: `missing_query` (empty or absent query when no `probes` are given), `invalid_regex`. `total` SHALL count matching entries; an entry SHALL match at most once, at its first matching string; only string values SHALL be searched. Text matching SHALL be case-insensitive and a regular expression case-sensitive, a leading `(?i)` making it case-insensitive (FR-TRNS-0124); with `tool` or a call-tied role the query SHALL match the call and result fields (FR-TRNS-0122). Record types the table lists as echoes (claude `queue-operation`, `api-request-blob`) SHALL be left out of lookup and probes unless `kind` names that type. `role` SHALL accept the entry roles, the event roles `interrupt, rejected_call, mid_turn_message, failed_call, skill_load, spawn_call`, `file_write` (FR-TRNS-0123) (matching the `diagnostics.event_refs` kinds, `spawn_call` = `spawn`) and the call roles; any other value SHALL return `invalid_parameter`. A tool result SHALL carry the tool, call role and spawn role of its call, and a failed call-layer result `failed_call`. The result SHALL be `{total, matches: [{ref, type, path, snippet}], missing?, probes?, probe_summary?, warnings}`.</statement>
  <rationale>Honouring the truncated exclude list keeps noise copies (Claude `api-request-blob`, Codex `item_completed` output duplicates [claude §11, codex §11]) from inflating counts. Tool and role filters serve probes (FR-TRNS-0097) and plain lookup; a file filter is not needed because aggregate refs already point at those entries. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0096.AC1" ears="event" when="query matches 140 entries" system="lookup" shall="return total 140 and 50 matches with refs and snippets"/>
    <criteria id="FR-TRNS-0096.AC2" ears="event" when="area is s01e9dd6b and query is `git push`" system="lookup" shall="return only matches inside that thread"/>
    <criteria id="FR-TRNS-0096.AC3" ears="unwanted" if="regex is true and query is `(`" system="lookup" shall="return invalid_regex"/>
    <criteria id="FR-TRNS-0096.AC4" ears="event" when="query occurs only in a Codex `session_meta.base_instructions` text excluded at truncated" system="lookup" shall="return that entry's ref"/>
  </acceptance>
  <implementationNotes>Implemented: lookup.ts, engine/probe-sink.ts (an echo type reaches the plain query only when `kind` names it, and a probe only when its own `kind` names it).</implementationNotes>
</req>

### FR-TRNS-0097 lookup probes

<req id="FR-TRNS-0097" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0052, FR-TRNS-0092, FR-TRNS-0096"
     implementation="Implemented">
  <title>lookup evaluates caller-supplied probes</title>
  <statement>lookup SHALL accept `probes`, a path to a JSON file or an inline JSON list, holding at most 200 probes; when `probes` is given, `query` SHALL NOT be required. Each probe SHALL carry `id` (unique in the list) and `pattern` (text, or a regular expression when its `regex` is true), and MAY carry the filters `tool` (normalized tool name), `role` (an entry role (FR-TRNS-0036) or a call role (FR-TRNS-0052)), `area` (FR-TRNS-0092) and `kind` (record type), count bounds `min` and `max`, and `before` or `after` naming another probe id, with `order_scope` `thread` or `session` (default `session`). Matching SHALL follow FR-TRNS-0096. A malformed probe, a duplicate id, a `before`/`after` naming an unknown id, or a cycle in the ordering SHALL return `invalid_probe` naming the probe; more than 200 probes SHALL return `invalid_parameter`. Probe files are caller data; the command SHALL hold no probe names or patterns of its own. When a probe gives `max` 0 and no `min`, `min` SHALL default to 0, so a must-not-occur probe passes when there is no match. `probes` SHALL be read as inline JSON when the string starts with `[`, else as a file path (on MCP it MAY be a list); an unreadable file SHALL return `path_not_found` or `invalid_path` naming `probes`, and an empty list SHALL count as no probes. `invalid_probe` SHALL also cover a field outside `id, pattern, regex, tool, role, area, kind, min, max, before, after, order_scope`, an unknown role, `min` above `max`, both `before` and `after`, and an invalid probe `area` or regex.</statement>
  <rationale>One probe file runs unchanged on a baseline and a candidate session, so a caller turns expected instruction effects into checks without new code. Running on lookup keeps one engine. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0097.AC1" ears="event" when="probes lists 3 valid probes and no query is given" system="lookup" shall="evaluate the 3 probes"/>
    <criteria id="FR-TRNS-0097.AC2" ears="unwanted" if="a probe's before names an id not in the list" system="lookup" shall="return invalid_probe naming that probe with help attached"/>
    <criteria id="FR-TRNS-0097.AC3" ears="unwanted" if="probe A is before B and B is before A" system="lookup" shall="return invalid_probe"/>
    <criteria id="FR-TRNS-0097.AC4" ears="unwanted" if="probes holds 201 probes" system="the transcript command" shall="return invalid_parameter naming probes"/>
  </acceptance>
  <implementationNotes>Implemented: probes.ts, index.ts:checkInput, engine/probe-sink.ts.</implementationNotes>
</req>

### FR-TRNS-0098 Probe results

<req id="FR-TRNS-0098" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0070, FR-TRNS-0097"
     implementation="Implemented">
  <title>One verdict row per probe</title>
  <statement>For each probe, lookup SHALL return one row: `id`, `verdict` (`pass`, `fail` or `not_recorded`), `count` of matching entries, `first_ref`, `last_ref`, `threads`, and for an ordering probe the two first-occurrence refs compared (per thread when `order_scope` is `thread`). `pass` SHALL mean the count is within `min`/`max` (default min 1, no max) and the ordering, if any, holds; `fail` otherwise. A probe whose filter needs a dimension the format does not record (for example `tool` on Cursor results, or a role the format lacks) SHALL be `not_recorded` with the reason (FR-TRNS-0070), never `fail`; an ordering probe whose other probe has no match SHALL be `fail`. The result SHALL add a summary of totals by verdict. Rows SHALL NOT be cut; they SHALL be paged (FR-TRNS-0100), and `probe_summary` SHALL count every probe, not only the rows of the page. A row SHALL be `{id, verdict, count, first_ref?, last_ref?, threads, threads_more?, order?, reason?}` with `order {scope, self_ref?, other_ref?, per_thread?, per_thread_more?}`; `threads` SHALL list the first 5 threads with a match, in the order met, and `threads_more` the number of further ones; `per_thread` SHALL list at most 5 pairs, pairs that fail first, and `per_thread_more` the number of further pairs, the verdict being decided on every pair; rows under `probes` and the summary as `probe_summary {pass, fail, not_recorded}`. Verdicts SHALL be decided in the order not_recorded, count bounds, ordering. With `order_scope` `session`, ordering SHALL compare the earliest timed occurrences when both have one, else first occurrences in read order within one thread; first occurrences in different threads with no times SHALL give `not_recorded` with a reason. With `thread`, only threads holding both probes count, and none SHALL give `fail`.</statement>
  <rationale>A verdict per expectation with evidence refs is what a caller compares across runs; `not_recorded` keeps format gaps from reading as failures. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0098.AC1" ears="event" when="a probe with max 0 matches 2 entries" system="lookup" shall="return verdict fail with count 2 and both refs"/>
    <criteria id="FR-TRNS-0098.AC2" ears="event" when="probe A is before B and A first matches at main:40 while B first matches at main:90" system="lookup" shall="return pass with refs main:40 and main:90"/>
    <criteria id="FR-TRNS-0098.AC3" ears="event" when="a probe filters by role ask_user on a format that records no ask tool" system="lookup" shall="return verdict not_recorded with a reason"/>
    <criteria id="FR-TRNS-0098.AC4" ears="event" when="5 probes pass and 2 fail" system="lookup" shall="return summary pass 5, fail 2, not_recorded 0"/>
    <criteria id="FR-TRNS-0098.AC5" ears="event" when="a probe matches in 8 threads" system="lookup" shall="list 5 threads and give threads_more 3"/>
    <criteria id="FR-TRNS-0098.AC6" ears="event" when="an ordering probe with order_scope thread holds in 5 threads and fails in 2" system="lookup" shall="return verdict fail, list 5 pairs with the 2 failing pairs first and give per_thread_more 2"/>
  </acceptance>
  <implementationNotes>Implemented: engine/probe-sink.ts, probe-schemas.ts, lookup.ts. engine/probe-sink.ts (`ROW_THREADS_LISTED` 5, `threads_more`, `per_thread_more`), output-types.ts.</implementationNotes>
</req>

## Errors

### FR-TRNS-0099 Error codes

<req id="FR-TRNS-0099" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-ARCH-0011, FR-SHRD-0004"
     implementation="Implemented">
  <title>Error codes and warning codes</title>
  <statement>The command SHALL return these error codes and no result; details such as a detected agent or a main-file path go in the error detail:

| Code | Subcommands | Usage error (help attached) |
|---|---|---|
| `unsupported_agent` | all | yes |
| `invalid_parameter` | all | yes |
| `path_not_found`, `invalid_path` | all | no |
| `agent_mismatch`, `unsupported_store`, `not_main_file` | all | no |
| `invalid_area` | dig, extract, lookup | yes |
| `invalid_level` | dig | yes |
| `missing_query` | lookup | yes |
| `invalid_regex`, `invalid_probe` | lookup | no (FR-TRNS-0124) |

Conditions that degrade but do not stop a call SHALL be warnings (FR-TRNS-0037 shape), never errors: `sqlite_unavailable`, `unknown_type`, `malformed_line`, `not_recorded`, `unlinked_thread`, `copied_history`, `twin_session_file`, `stale_refs`, `sidecar_unreadable`, `anomaly`, `budget_exceeded`. Errors SHALL take the form `<code>: <detail>`. `path_not_found` and `invalid_path` SHALL also cover `codex_root` and a lookup `probes` file, the detail naming the input. `invalid_parameter` SHALL also cover an unknown `sections` name, a malformed `path_classes` item, an unknown `role` value, more than 200 probes a lookup `probes_offset` at or past the number of probes, and a lookup `probes_offset` given without probes. A missing required input and a value of the wrong type SHALL be usage errors from input validation (FR-SHRD-0001).</statement>
  <rationale>A missing optional source or an unknown record type must not cost the caller the rest of the session. Inferred: the field names, defaults and edge rules in the final sentences of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0099.AC1" ears="unwanted" if="dig is called with level summary" system="dig" shall="return invalid_level with help attached"/>
    <criteria id="FR-TRNS-0099.AC2" ears="unwanted" if="path does not exist" system="the transcript command" shall="return path_not_found without help"/>
    <criteria id="FR-TRNS-0099.AC3" ears="unwanted" if="lookup is called with probes_offset and no probes" system="lookup" shall="return invalid_parameter"/>
  </acceptance>
  <implementationNotes>Implemented: errors.ts, index.ts:checkInput, session/resolve.ts, engine/area.ts, engine/area-match.ts, probes.ts, types.ts:WarningCode. lookup.ts (`probes_offset` past the end).</implementationNotes>
</req>

## Output Ceiling and Token Leaders

### FR-TRNS-0100 Output ceiling
<req id="FR-TRNS-0100" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0065, FR-TRNS-0071, FR-TRNS-0091, FR-TRNS-0096"
     implementation="Implemented">
  <title>No output over 28,000 bytes</title>
  <statement>Every output of stats, extract, dig, lookup and of each help topic SHALL be at or under 28,000 bytes of compact JSON, apart from the warnings a call cannot drop. A `budget_bytes` above 28000 SHALL be lowered to 28000 with a `budget_clamped` warning. extract, when its cut result is still over the budget, SHALL page whole units out and name, in `cut`, a call that shows each page: first whole sections when the call selected several (largest first, each reached by a call of that section alone), then thread rows (pages of thread aliases, `--sections threads --area <aliases>`), then per-thread maps inside diagnostics (pages of thread aliases), then a lone section left with narrower calls. No content SHALL be lost: following the calls named in `cut` SHALL reach every item the call would show without a budget. extract SHALL take `offset`: given, every list of aggregates and every list of measures in diagnostics shows at most `top_n` items from item `offset` on (page mode), the section carries `offset`, and while items follow, `cut` SHALL name the call of the next page. The item cut of a list (FR-TRNS-0071 steps 7 and 9) SHALL name the page call that continues after the items shown. A narrower call SHALL be a smaller `top_n` for a lone section (list sections in page mode, from `offset` 0 when the call gave none), or one call per half of the covered threads for a cut named by the current call; a call that shows what the current call shows, the first page of the same `top_n` included, SHALL never be named. A page call SHALL keep the call's area and, for list sections, its offset. lookup SHALL keep matches with snippets while they fit, then the refs of further matches in `more_refs`, then count the rest in `unshown`; lookup SHALL skip the first `offset` matches (default 0) and, while at least one match is shown and matches follow the shown ones, SHALL give `next_offset`, the offset of the call that continues, always past the call's own `offset`; lookup SHALL keep at least one match shown (with its snippet or in `more_refs`) while the window holds any. lookup SHALL page the probe rows: a call SHALL return the rows from `probes_offset` (default 0) that fit about 9,000 bytes, at least one, with `probe_total` (the probes of the call) and, while rows follow, `probes_next_offset`, the `probes_offset` of the call that continues, always past the call's own; a `probes_offset` at or past `probe_total` SHALL return `invalid_parameter`. The help topic of schemas SHALL be split into `schemas` (extract), `schemas-stats` (stats), `schemas-diagnostics` (the diagnostics section) and `schemas-dig-lookup` so each stays under the ceiling; the default path class table, the probe rules, the notes on the stats tables and on seldom used extract fields SHALL be served by the help topics `path-classes`, `probes`, `stats-tables`, `what` and `extract-fields`, and the default help SHALL stay under 15,000 characters. A page call SHALL never name the call that names it.</statement>
  <rationale>User: every tool output stays at or under 28,000 characters by design; the harness moves a longer output to a file and the reader sees 2 KB. Bytes are never fewer than characters, so a byte ceiling holds the character rule. User: "We still don't cut, but instead we allow to paginate." Inferred: the paging order, the field names, `offset` page mode and the topic split.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0100.AC1" ears="event" when="extract runs with no options on a session of 98 threads whose cut result is 168 KB" system="extract" shall="return at most 28,000 bytes with overflowed true and cut entries naming the calls for the sections paged out"/>
    <criteria id="FR-TRNS-0100.AC2" ears="event" when="extract --sections threads runs on that session" system="extract" shall="return the thread rows that fit and one cut entry per page of the rest, each with a threads call whose area lists the page's aliases"/>
    <criteria id="FR-TRNS-0100.AC3" ears="event" when="a call passes budget_bytes 90000" system="extract or dig" shall="use 28000 and add a budget_clamped warning"/>
    <criteria id="FR-TRNS-0100.AC4" ears="event" when="lookup finds 800 matches with max_matches 2000" system="lookup" shall="return at most 28,000 bytes: snippets first, then more_refs, then unshown, adding up to 800"/>
    <criteria id="FR-TRNS-0100.AC5" ears="unwanted" if="a lone selected section stays over the budget after its rows and per-thread maps are paged" system="extract" shall="drop that section and name narrower calls that show it between them"/>
    <criteria id="FR-TRNS-0100.AC6" ears="event" when="extract --sections aggregates --top-n 40 --offset 0 runs on a session of 150 read files" system="extract" shall="show 40 files and name the call with offset 40; following the next-page calls reaches all 150 files in 4 calls"/>
    <criteria id="FR-TRNS-0100.AC7" ears="event" when="lookup finds 70 matches with max_matches 20" system="lookup" shall="give next_offset 20; the calls with each next_offset return all 70 matches in 4 calls"/>
    <criteria id="FR-TRNS-0100.AC8" ears="event" when="lookup runs 200 probes whose rows are over 9,000 bytes" system="lookup" shall="return the rows that fit, probe_total 200 and probes_next_offset; the calls with each probes_next_offset return all 200 rows"/>
    <criteria id="FR-TRNS-0100.AC9" ears="unwanted" if="probes_offset is 200 on a call with 200 probes" system="lookup" shall="return invalid_parameter"/>
  </acceptance>
  <implementationNotes>Implemented: engine/page.ts (narrower, pageCalls), engine/budget.ts (pageEntries, continuation), engine/overview-agg.ts and engine/diagnostics-shape.ts (page mode), extract.ts, dig.ts, engine/dig-emit.ts, lookup.ts (offset, next_offset), index.ts (schemas topics), help-content.ts. lookup.ts (`pageProbeRows`, `PROBE_ROOM`, `probes_offset`, `probe_total`, `probes_next_offset`; `next_offset` only when a match is shown).</implementationNotes>
</req>

### FR-TRNS-0101 Token leaders and phases
<req id="FR-TRNS-0101" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0061, FR-TRNS-0062, FR-TRNS-0068, FR-TRNS-0070, FR-TRNS-0085"
     implementation="Implemented">
  <title>Where the tokens went: main versus subagents, largest threads, phases</title>
  <statement>Over the threads of the call's area, `stats.token_split` SHALL give the token total (input + cache_read + cache_write + output; reasoning is inside output), the main and subagents totals and shares, the largest thread (alias, total, share, peak context) and up to 3 subagent threads with the most tokens. When the main thread is in the area, `diagnostics.phases` SHALL give one row per main-thread prompt record (phase number from 1, the prompt's ref, tokens, share of the area total), a prompt inside a running turn starting a phase too, plus phase 0 before the first prompt when it holds tokens; the tokens of a row SHALL be its own model calls (a call belongs to the phase where its usage is recorded) plus every subagent spawned in it with its descendants, a child of main with no spawning call counting in the phase of its creation time (else its first record time); and the largest row. Rows SHALL be `{phase, ref, tokens, share}`. Shares SHALL be rounded to 4 decimals. Both SHALL be absent when no thread in the area recorded tokens (FR-TRNS-0070).</statement>
  <rationale>Diagnosing a harness starts with where tokens went: which thread, which user request and its delegated work. One call answers it instead of summing per-thread rows. Inferred: the shape, the top-3 limit and the rounding.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0101.AC1" ears="event" when="main holds 75 of 100 tokens and two subagents 20 and 5" system="extract" shall="give main_share 0.75, subagents_share 0.25, largest main and top_subagents in order 20, 5"/>
    <criteria id="FR-TRNS-0101.AC2" ears="event" when="turn 1 of main spends 10 tokens and spawns a subagent whose subtree spends 70, and turn 2 spends 20" system="extract" shall="give phase rows 80 (share 0.8) and 20 (share 0.2), largest turn 1"/>
    <criteria id="FR-TRNS-0101.AC4" ears="event" when="a codex main thread's prompt 4 and prompt 5 fall in one turn, and a guardian child created before the first prompt has no spawning call" system="extract" shall="give phases 4 and 5 their own rows and count the child in phase 0"/>
    <criteria id="FR-TRNS-0101.AC3" ears="event" when="agent is cursor" system="extract" shall="leave out token_split and phases"/>
  </acceptance>
  <implementationNotes>Implemented: engine/leaders.ts (phasesOf by prompt), engine/thread-data.ts (promptPhases), engine/analyzer.ts, engine/overview.ts, output-types.ts, schemas.ts.</implementationNotes>
</req>

### FR-TRNS-0102 File scopes

<req id="FR-TRNS-0102" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0063, FR-TRNS-0074, FR-TRNS-0080, FR-TRNS-0081, FR-TRNS-0085"
     implementation="Implemented">
  <title>File counts per scope next to the all-method totals</title>
  <statement>Over the call's area, `stats.file_scopes` SHALL count file operations per scope: `native` (the agent's own file tools, plus the Codex `CommandExecution` parsed_cmd and `FileChange` items), `format`, `patch` and `shell` (shell-heuristic), each with `reads` and `distinct_read`, `written` and `distinct_written` (write, append, edit and create; a shell-heuristic create, which is mkdir, touch, cp or mv, and a directory token `.`, `..` or a path ending in a separator are no written file; in the `shell` scope only the file operands named below, no append), `deleted` (distinct paths) and `most_read {count, files_at_max, paths}` (at most 3 paths, ties in first-seen order). Every scope SHALL be given, a scope with no operation as zeros. `native` SHALL add `cross_thread_reads` (distinct paths read natively by more than one thread) and, when subagent threads are in the area with the main thread, `subagents_distinct_written` (native and patch scopes) and `subagents_written_also_by_main`. `file_scopes.distinct_written_any` SHALL count distinct written paths over every scope. Each Codex parsed_cmd read entry SHALL count once, also when one command lists the same path twice. `aggregates` SHALL list files per `<scope>:<group>` (groups read, written, deleted) as `{path, count, ops?, threads?, refs}` ranked by count and cut like the other aggregate lists; `ops` SHALL name the operations of a written file and `threads` the threads that read it when more than one. `facets` SHALL add `fetch_host` (hosts of URLs of fetch and search tools) and `shell_host` (hosts of shell-heuristic URLs) next to `web_host`, each host counted once per call; `shell_host` SHALL fold values beyond the first 20 (or `top_n` when smaller) into `other`. The all-method totals SHALL be `stats.all_methods {file_reads, file_writes, file_edits, file_deletes, distinct_files}` (FR-TRNS-0074), given after `file_scopes`. The `shell` scope SHALL count only file operands: reads by cat, head, tail, nl, less, more, bat, tac and `sed` without `-i`; writes by `>` and tee without `-a`; edits by `sed -i`; deletes by rm; an operand counts only when it holds no glob character, is no directory token and has a file extension or is an absolute or home path. Appends (`>>`, `tee -a`), wc and awk operands, interpreter one-liner paths, fetch outputs and git paths SHALL stay out of the shell scope; they stay in the all-method totals and the file lists. `shell.by_source` SHALL give `{ops, distinct}` per source group: `cat|head|tail`, `sed -n`, `nl|less|more|bat|tac`, `>`, `tee`, `sed -i`, and `>>|tee -a` (appends, listed only there).</statement>
  <rationale>A native-only count and a mixed count next to each other were read as one: answers took the shell-inflated total. Separate scopes answer "what did the agent read with its read tool" and "what did the shell touch" without merging guesses into exact counts. Inferred: the scope names, the native tool list for Codex, the written-group rule and the field names.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0102.AC1" ears="event" when="a thread reads a.md with Read twice and with cat once" system="extract" shall="give native reads 2, distinct_read 1 and shell reads 1, while all_methods.file_reads is 3"/>
    <criteria id="FR-TRNS-0102.AC2" ears="event" when="a Codex CommandExecution item lists parsed_cmd read a.md twice and an ImageView item reads shot.png" system="extract" shall="give native reads 2, distinct_read 1 and format reads 1"/>
    <criteria id="FR-TRNS-0102.AC3" ears="event" when="main and a subagent both Read a.md and only the subagent reads b.md with cat" system="extract" shall="give native cross_thread_reads 1 and list only a.md under diagnostics cross_thread_reads"/>
    <criteria id="FR-TRNS-0102.AC4" ears="event" when="a Bash call runs mkdir d and writes out.txt with a redirect" system="extract" shall="list out.txt under aggregates file_scopes shell:written and not d"/>
    <criteria id="FR-TRNS-0102.AC5" ears="event" when="WebFetch fetches https://a.test/x and a Bash command holds https://b.test/y" system="extract" shall="give facet fetch_host a.test 1, shell_host b.test 1 and web_host both"/>
    <criteria id="FR-TRNS-0102.AC6" ears="event" when="a Bash command runs `cat a.md; wc -l b.md; echo x &gt;&gt; l.log; echo y &gt; w.txt`" system="extract" shall="give shell distinct_read 1 and distinct_written 1, and by_source `cat|head|tail` 1, `&gt;&gt;|tee -a` 1 and `&gt;` 1"/>
  </acceptance>
  <implementationNotes>Implemented: engine/aggregates.ts (scopeOf, groupOf, scoped), engine/file-scopes.ts, engine/collect.ts, engine/overview-agg.ts, engine/overview-stats.ts, engine/stats.ts (fetch_host, shell_host), engine/diag/delegation.ts (native cross-thread reads), dialects/codex-items.ts (parsed_cmd multiplicity), tables/codex.ts (nativeFormatTools), output-types.ts, schemas.ts, help-content.ts. Iteration 10: heuristics/shell.ts (via, countedShellOp, shellSourceOf), engine/aggregates.ts (shellSources), engine/overview-stats.ts (all_methods).</implementationNotes>
</req>

### FR-TRNS-0108 Highest repeat count below the threshold

<req id="FR-TRNS-0108" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0078"
     implementation="Implemented">
  <title>Highest identical-call count when no call repeats</title>
  <statement>When no call in the area repeats (FR-TRNS-0078 (a) lists none), extract SHALL give `diagnostics.repeat_max` = `{count: 1, below_threshold: true, tool, thread, first_ref}` naming the first call with a recorded input in processing order; it SHALL be absent when a repeat is listed. A call whose input is not recorded (a copilot VS Code tool part joined to no `toolCallRounds` call and holding no `rawInput`) SHALL have no identity key and SHALL NOT count toward identical calls. A copilot VS Code tool part SHALL be joined to its round call by call id, else, per tool name in order, when that tool has as many unjoined parts as unjoined calls, part and round names compared without the `copilot_` prefix, case and separators and with the renamed tools mapped (`findTextInFiles` = `grep_search`, `findFiles` = `file_search`, `listDirectory` = `list_dir`, `replaceString` = `replace_string_in_file`, `multiReplaceString` = `multi_replace_string_in_file`, `searchCodebase` = `semantic_search`).</statement>
  <rationale>Asked for the highest repeat count, an answer with no repeats gave the count without the tool, thread or ref; the first call is the stable pick among equal counts. An empty input key made every unjoined VS Code part of a tool look identical. Per-tool joining recovers arguments when the round total differs from the part total.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0108.AC1" ears="event" when="a session has 7 calls with 7 different inputs, the first a Read at main:20" system="extract" shall="give repeat_max {count 1, below_threshold true, tool Read, thread main, first_ref main:20} and an empty repeated_calls"/>
    <criteria id="FR-TRNS-0108.AC2" ears="event" when="a VS Code request has 6 copilot_readFile parts joined to no round call and no rawInput" system="extract" shall="list no repeated call for them"/>
    <criteria id="FR-TRNS-0108.AC3" ears="event" when="a VS Code request has 2 copilot_readFile parts and 1 copilot_findTextInFiles part against round calls read_file x2, grep_search x1 and run_in_terminal x1" system="extract" shall="give each part the arguments of its round call in order"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/repetition.ts (firstCall), engine/diagnostics-shape.ts (repeat_max), dialects/copilot-vscode-facts.ts (reqInfo per-tool join, ROUND_NAME, inputKey).</implementationNotes>
</req>

### FR-TRNS-0109 Not-recorded fields named, never 0

<req id="FR-TRNS-0109" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0070, FR-TRNS-0073, FR-TRNS-0079"
     implementation="Implemented">
  <title>Fields a format lacks are absent and named</title>
  <statement>A field the format does not record SHALL be absent, never 0, an empty list or a hash, and a `not_recorded` warning SHALL name it: the `per_call_failures` warning SHALL name `failure_signatures`, `failure_runs` and the failed counts; the `hook_context` warning SHALL name `hook_context`, `no_hook_context` and hook-context loads; copilot CLI subagent thread rows SHALL have no `turns` (no turn event names an agent), with a `subagent_turns` warning. `failure_signatures` SHALL hold call failures only. Turn-level error signatures (tool `turn`, codex and cursor turn ends, FR-TRNS-0079) SHALL be listed apart in `turn_failure_signatures`, present only when one was found, with `omitted_items.turn_failure_signatures`. A copilot VS Code request with `errorDetails` SHALL give no signature. `stats.not_recorded` and `diagnostics.not_recorded` SHALL map each failure field left out to its reason (stats: `failed_calls`, `failure_runs`, `facets.failed_tool`; diagnostics: `failure_runs`, `failure_signatures`, `event_refs.failed_call`), so a reader answers not recorded, never 0 or none. A format that records call failures for some tool kinds only SHALL give `diagnostics.failures_recorded_for {tool_kinds, calls, failed}` over the area; there `failure_runs` SHALL be absent, and `failure_signatures` SHALL be listed (an empty list meaning none of those calls failed) when at least one such call is in the area, else absent together with `event_refs.failed_call` and the `failed_tool` facet.</statement>
  <rationale>Answers gave a 0 or "none" where the format records nothing (copilot CLI subagent turns, Cursor failure signatures) and gave turn-level errors (a cursor user abort, a VS Code cancel) as tool-failure signatures. An absent field named in a warning reads as "not recorded"; an absent field not named reads as cut or paged.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0109.AC1" ears="event" when="a Cursor session without SQLite has 10 turn ends with error User aborted request" system="extract" shall="give no failure_signatures, a turn_failure_signatures item `turn: User aborted request` with count 10, and a per_call_failures warning naming failure_signatures"/>
    <criteria id="FR-TRNS-0109.AC2" ears="event" when="a copilot CLI session has one explore subagent" system="extract" shall="give its thread row no turns and add a subagent_turns not_recorded warning"/>
    <criteria id="FR-TRNS-0109.AC3" ears="event" when="a VS Code request is canceled with errorDetails Canceled" system="extract" shall="list no failure or turn signature for it"/>
    <criteria id="FR-TRNS-0109.AC4" ears="event" when="a VS Code session has no MCP tool part" system="extract" shall="give no failure_runs, failure_signatures or event_refs.failed_call, and name all three in diagnostics.not_recorded"/>
    <criteria id="FR-TRNS-0109.AC5" ears="event" when="a VS Code session has one MCP tool part that did not fail" system="extract" shall="give failure_signatures as an empty list, failures_recorded_for {tool_kinds [mcp], calls 1, failed 0}, and failure_runs named in diagnostics.not_recorded"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/signatures.ts (turnItems), engine/diagnostics-shape.ts, engine/stats.ts (NOT_RECORDED_FIELDS), engine/overview.ts, tables/copilot.ts (subagentTurnsNotRecorded), dialects/copilot-vscode-facts.ts. Iteration 10: engine/recorded.ts (failureGaps), engine/diag/index.ts (failureCover), engine/overview-stats.ts.</implementationNotes>
</req>

### FR-TRNS-0110 Subagent link mechanism

<req id="FR-TRNS-0110" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0041, FR-TRNS-0050"
     implementation="Implemented">
  <title>How a subagent is linked to its parent, per format</title>
  <statement>The `session` section SHALL carry `subagent_link`, a fixed text per format naming how a subagent is linked to its parent, given whether or not the session holds a subagent: claude a separate file `<session>/subagents/agent-<agentId>.jsonl`, records carrying agentId and the parent sessionId, the parent Agent or Task result carrying `toolUseResult.agentId` or, for a nested subagent, an `agentId:` line in its text (FR-TRNS-0126); codex a separate rollout file whose session_meta carries `parent_thread_id` (`forked_from_id` for forks) and `source.subagent`; copilot CLI inline events carrying agentId and `data.parentToolCallId`; copilot VS Code inline tool parts carrying `subAgentInvocationId`; cursor folder nesting `<parent>/subagents/<id>.jsonl` only, with no parent id key.</statement>
  <rationale>An answer about a session without subagents could not say how the format links them; the mechanism is a property of the format, not of the session.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0110.AC1" ears="event" when="extract runs on a Cursor session with no subagent file" system="extract" shall="give session.subagent_link naming folder nesting and no parent id key"/>
  </acceptance>
  <implementationNotes>Implemented: tables/claude.ts, tables/codex.ts, tables/copilot.ts, tables/cursor.ts (subagentLink), engine/overview.ts (sessionOf).</implementationNotes>
</req>

### FR-TRNS-0111 User records per thread

<req id="FR-TRNS-0111" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0061"
     implementation="Implemented">
  <title>User records that carry no tool result, per thread</title>
  <statement>For claude, each thread row SHALL carry `user_records`: the records of type `user` in the thread file that hold no `tool_result` block (prompts, injected inputs, skill bodies, peer messages), copies excluded. A format whose dialect does not mark user records SHALL leave the field out.</statement>
  <rationale>A subagent has one turn (its spawn prompt) but often several user inputs; turns alone hide them.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0111.AC1" ears="event" when="a claude subagent file holds a first prompt, one skill-body meta record, one follow-up user record and one tool result record" system="extract" shall="give that thread row user_records 3 and turns 1"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude-facts.ts (userRecord), engine/analyzer.ts, engine/thread-data.ts, engine/overview.ts.</implementationNotes>
</req>

### FR-TRNS-0112 Empty-input tool calls

<req id="FR-TRNS-0112" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0063, FR-TRNS-0074"
     implementation="Implemented">
  <title>Count of tool calls with an empty input</title>
  <statement>stats SHALL give `empty_input_calls`: call-layer tool calls in the area whose input is empty (an object with no key, an empty string or null), an item-layer call that repeats a direct call excluded. The count SHALL be 0, not absent, when no call has an empty input.</statement>
  <rationale>Empty-input calls (for example advisor calls) are a call pattern a diagnosis asks about; 0 is a recorded value because every format records call input.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0112.AC1" ears="event" when="a session has one advisor call with input {} and one Bash call with a command" system="extract" shall="give stats empty_input_calls 1"/>
  </acceptance>
  <implementationNotes>Implemented: engine/stats.ts, engine/overview-stats.ts.</implementationNotes>
</req>

### FR-TRNS-0113 VS Code session header

<req id="FR-TRNS-0113" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Could" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-08"
     depends="FR-TRNS-0002, FR-TRNS-0070"
     implementation="Implemented">
  <title>Header of a VS Code chat session</title>
  <statement>For a copilot VS Code session, `session.header` SHALL give `version`, `initial_location`, `creation_date` (ISO) from the session object, `canceled_requests` (requests with `isCanceled` true after replay) and, for a `.jsonl` mutation log, `log_lines`, `log_kinds` (lines per kind) and `log`: the first 50 lines as `{line, kind, path?}`, `path` being the first two keys of the mutation path and never a value, the rest counted in `log_omitted`. Other formats SHALL leave `header` out.</statement>
  <rationale>Session identity and the shape of the mutation log are in no entry, so neither dig nor lookup reaches them.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0113.AC1" ears="event" when="a VS Code log holds a kind 0 line, a kind 1 line on customTitle and a kind 2 line pushing a canceled request" system="extract" shall="give header log_lines 3, log_kinds {0: 1, 1: 1, 2: 1}, the three (line, kind, path) rows and canceled_requests 1"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/copilot-vscode-replay.ts (log), dialects/copilot-vscode.ts (headerOf), session/files.ts, extract.ts, engine/overview.ts.</implementationNotes>
</req>

## Eval Fixes 2026-12-09

Units from the init-workspace-flow eval reports of 2026-12-08 and 2026-12-09 (list B). AI-authored.

### FR-TRNS-0114 Collaboration calls inside a Codex code-mode script

<req id="FR-TRNS-0114" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0050, FR-TRNS-0052, FR-TRNS-0073, FR-TRNS-0077, FR-TRNS-0078, FR-TRNS-0085"
     implementation="Implemented">
  <title>Spawns, waits and messages a Codex `exec` script makes</title>
  <statement>For codex, each `tools.collaboration__<name>({...})` call in the input of a code-mode `exec` call SHALL be an item-layer call of that `exec` call, at the `exec` entry, in source order: tool `<name>` normalized by the table, its literal arguments only (strings, numbers, booleans, null; any other value absent), the script read as text and never run (FR-TRNS-0038). A `spawn_agent` call SHALL be a spawn (spawn row, `subagents`, `event_refs.spawn`, spawn ref at the `exec` entry), linked to the child named by the next `SubAgentActivity` item of kind `started` whose `agent_path` is `/root/<task_name>`, else to the oldest spawn not yet linked. `send_message` and `followup_task` SHALL be sent messages. The `exec` call SHALL take the role its calls give (FR-TRNS-0052), in the order ask_user, wait, sleep, status, plan, the first `timeout_ms` among them, and a timed-out return from any output part holding `"timed_out": true`, so polling (FR-TRNS-0078) and `wait_subagents` (FR-TRNS-0077) count it. These item-layer calls SHALL NOT count in `tool_calls` and SHALL add no time event of their own.</statement>
  <rationale>Eval 2026-12-08 (Codex, `features.multi_agent_v2.non_code_mode_only=false`): every spawn, wait and message ran inside `exec`; the CLI reported 0 subagents and 0 polling calls against 3 spawns and 26 waits in the raw rollout.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0114.AC1" ears="event" when="an exec script calls collaboration__spawn_agent with task_name k and a SubAgentActivity started item names agent_path /root/k" system="extract" shall="count 1 subagent, link the child to that spawn with the spawn ref at the exec entry, and keep tool_calls at the call layer"/>
    <criteria id="FR-TRNS-0114.AC2" ears="event" when="two consecutive exec scripts each call collaboration__wait_agent with timeout_ms 20000 and one returns timed_out true" system="extract" shall="give both exec calls role wait and list one polling loop with count 2, timeouts 20000, timed_out 1 and tools {wait_agent: 2}"/>
    <criteria id="FR-TRNS-0114.AC3" ears="event" when="one exec script calls wait_agent and list_agents, and a plain exec call follows before the next wait" system="extract" shall="give the first exec role wait and count no polling loop"/>
    <criteria id="FR-TRNS-0114.AC4" ears="event" when="one exec script calls send_message and followup_task" system="extract" shall="count 2 sent messages and 2 item-layer calls"/>
  </acceptance>
  <implementationNotes>Implemented: heuristics/code-mode.ts (scanner), dialects/codex-calls.ts, dialects/codex-items.ts, dialects/codex-state.ts, engine/diag/roles.ts (callRoleSource), engine/diag/repetition.ts, engine/diag/time.ts (timeless), dialects/types.ts (`call.runs`, `timeless`).</implementationNotes>
</req>

### FR-TRNS-0115 Claude prompts recorded without origin

<req id="FR-TRNS-0115" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0066"
     implementation="Implemented">
  <title>Headless and slash-command prompts start a Claude turn</title>
  <statement>On the claude main thread, a non-meta `user` record that holds no tool result and no `origin` SHALL start a turn when it carries `turnOrigin` `sdk` (a headless prompt; turn origin `sdk`) or when its text opens with `<command-message>` (a slash command the user ran). A record that opens with `<command-name>` (a local command) SHALL stay an injected input.</statement>
  <rationale>Eval 2026-12-08 (Claude, headless `/rosetta:init-workspace-flow`): main:10 was an injected input, so main showed prompts 0, turns 0 and no phase row. Local sessions: skill and custom slash commands open with `<command-message>`, built-in local commands with `<command-name>`; only the headless prompt carries `turnOrigin: sdk`.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0115.AC1" ears="event" when="a headless Claude main thread opens with a user record whose text starts with `&lt;command-message&gt;` and has no origin" system="extract" shall="count 1 prompt and 1 turn"/>
    <criteria id="FR-TRNS-0115.AC2" ears="event" when="a Claude user record with turnOrigin sdk opens with another tag" system="extract" shall="start a turn with origin sdk"/>
    <criteria id="FR-TRNS-0115.AC3" ears="event" when="a Claude user record opens with `&lt;command-name&gt;`" system="extract" shall="count it as an injected input"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude-facts.ts.</implementationNotes>
</req>

### FR-TRNS-0116 Shell poll loops

<req id="FR-TRNS-0116" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0052, FR-TRNS-0078"
     implementation="Implemented">
  <title>A shell loop that sleeps is a sleep call; a sleep call is a poll loop</title>
  <statement>A shell command holding a `for`, `while` or `until` loop whose body runs `sleep` at a command position SHALL have the leading verb `sleep` (role `sleep`, FR-TRNS-0052), whatever its first statement; the command text is read whole, heredoc bodies included. FR-TRNS-0052.AC3 stays: a command with no such loop keeps the first-statement rule. A call with role `sleep` SHALL count as a polling loop (FR-TRNS-0078) on its own when no other wait, sleep or status call is next to it; next to them it counts in their run.</statement>
  <rationale>Eval 2026-12-08 (Claude): main polled with `for … sleep 10; done` and `sleep N; check` calls; the CLI reported polling 0. Claude Code itself blocks `sleep N` followed by a command as polling. Inferred: a lone sleep call is a wait-then-check poll; a lone wait call (one long wait) is not.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0116.AC1" ears="event" when="a Bash command is `cd /w; for i in $(seq 1 55); do [ -f a ] &amp;&amp; break; sleep 10; done; ls`" system="the engine" shall="give the call role sleep"/>
    <criteria id="FR-TRNS-0116.AC2" ears="event" when="a thread runs a sleep loop call, a Read, then two sleep calls in a row" system="extract" shall="list two polling loops with counts 1 and 2 and polling_calls 3"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude-content.ts (sleepsInLoop, shellVerbOf; loops found by a linear keyword scan, `loopBodies`), engine/diag/repetition.ts.</implementationNotes>
</req>

### FR-TRNS-0117 One failed-call definition

<req id="FR-TRNS-0117" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0073, FR-TRNS-0079, FR-TRNS-0084, FR-TRNS-0096"
     implementation="Implemented">
  <title>stats, event_refs, lookup and failure runs count the same failed calls</title>
  <statement>A failed call SHALL be one definition for stats `failed_calls`, thread rows, `event_refs.failed_call`, lookup and probe role `failed_call`, and failure runs: a call-layer result that failed, or whose call ran failed items (codex `CommandExecution` items of an `exec` or `exec_command` call), counted once per operation at that result; a failed item that its call counts SHALL add no failure of its own. A call counted through its failed items SHALL have method `format`. A codex call that did not fail itself (caption `Script completed`) SHALL take as error line the last non-empty line of its first failed item's output, or `exit code N` when that output is empty.</statement>
  <rationale>Eval 2026-12-08 (Codex): stats failed_calls 3, lookup failed_call 0, event_refs failed_call 0; all three signatures read `exec: Script completed`, the wrapper caption, while the item outputs end with the error (`ls: docs: No such file or directory`, `fatal: not a git repository …`).</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0117.AC1" ears="event" when="an exec call with caption Script completed ran one failed item whose output ends with `ls: docs: No such file or directory`" system="extract and lookup" shall="count 1 failed call in stats, event_refs and lookup role failed_call, at the exec output, with signature `exec: ls: docs: No such file or directory`"/>
    <criteria id="FR-TRNS-0117.AC2" ears="event" when="an exec call with caption Script failed ran two failed items" system="extract" shall="count 1 failed call with signature `exec: Script failed`"/>
    <criteria id="FR-TRNS-0117.AC3" ears="event" when="a direct exec_command fails and its same-id item fails" system="extract" shall="count 1 failed call with method format"/>
  </acceptance>
  <implementationNotes>Implemented: engine/failed-op.ts, engine/analyzer.ts, engine/aggregates.ts, engine/diag/event-refs.ts, engine/entry-filter.ts, engine/diag/repetition.ts, dialects/codex-items.ts (`countedBy`, item error line), dialects/codex-calls.ts.</implementationNotes>
</req>

### FR-TRNS-0118 Subagent wait for the parent

<req id="FR-TRNS-0118" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0077"
     implementation="Implemented">
  <title>`wait_parent_s` on subagent rows</title>
  <statement>On a subagent's thread and turn rows, the time FR-TRNS-0077 measures as waiting before a prompt SHALL be named `wait_parent_s` (waiting for the parent's follow-up), in place of `wait_user_s`; `active_s` SHALL be wall minus it. Session `wait_user_s` SHALL be the main thread's wait_user only, and session `active_s` = `wall_s` − `wait_user_s`.</statement>
  <rationale>Eval 2026-12-08 (Codex, headless, 1 user prompt): stats wait_user_s 192.7 came from the architect (97.1 s) and reviewer (95.5 s) waiting for the parent's follow-up between their turns.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0118.AC1" ears="event" when="a subagent's second prompt comes 49 s after its first turn ends" system="extract" shall="give that subagent row wait_parent_s 49 and no wait_user_s"/>
    <criteria id="FR-TRNS-0118.AC2" ears="event" when="main waits 98 s for the user and a subagent waits 49 s for main" system="extract" shall="give stats wait_user_s 98"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/time.ts, output-types.ts, schemas.ts.</implementationNotes>
</req>

### FR-TRNS-0119 Path classes of scripts and agent folders

<req id="FR-TRNS-0119" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0075, FR-TRNS-0087"
     implementation="Implemented">
  <title>Instruction versus project output for code-mode scripts</title>
  <statement>A raw call input that holds code-mode tool calls (`tools.<name>({...})`, codex `exec`) SHALL be classed by the inputs of those calls, each by the FR-TRNS-0075 input rule (explicit path field, else the path tokens of `cmd`, `command` or `pattern`), not by its other literals such as `workdir`; with no path among them, the call's file artifacts decide. The default table SHALL class as `agent` the paths `**/.*/agents/**` (agent folders inside agent config folders such as `.claude`, `.codex`, `.github`, `.cursor`) and `**/plugins/**/agents/*.md`, in place of `**/agents/*.md`, so a workspace `agents/` folder is `project`.</statement>
  <rationale>Eval 2026-12-08 (Codex): main:19 read four `.agents/skills/**` files in one `exec`; its `workdir` literal made the output `mixed`, and no output was classed as instruction. Rosetta's own workspace files (`agents/init-workspace-flow-state.md`, `agents/IMPLEMENTATION.md`) were classed `agent`.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0119.AC1" ears="event" when="an exec script runs exec_command with cmd `cat .agents/skills/a/SKILL.md .agents/skills/b/SKILL.md` and workdir /w/proj" system="extract" shall="class its output by the two SKILL.md paths only"/>
    <criteria id="FR-TRNS-0119.AC2" ears="event" when="paths /w/.claude/agents/architect.md and /w/agents/MEMORY.md are classed by the default table" system="extract" shall="give agent and project"/>
  </acceptance>
  <implementationNotes>Implemented: engine/diag/roles.ts (classPathsOf), heuristics/code-mode.ts, tables/path-classes.ts.</implementationNotes>
</req>

### FR-TRNS-0120 Grouped not-recorded warnings

<req id="FR-TRNS-0120" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0064, FR-TRNS-0070, FR-TRNS-0109"
     implementation="Implemented">
  <title>One warning per not-recorded reason</title>
  <statement>`not_recorded` warnings with the same reason and the same threads SHALL be one warning naming each metric in first-seen order, `<a>, <b> are not recorded: <reason>`; a single metric keeps `<a> is not recorded: <reason>`. Every metric SHALL still be named and every reason given (FR-TRNS-0070).</statement>
  <rationale>Eval 2026-12-08 (Codex): every call repeated the same 9 `not_recorded` warnings, about 2.3 KB per extract; 6 of them share one reason.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0120.AC1" ears="event" when="hooks and api_errors are not recorded for the same threads with reason `the format does not record it`, and model needs include_sqlite" system="the command" shall="return `hooks, api_errors are not recorded: the format does not record it` and `model is not recorded: needs include_sqlite`"/>
  </acceptance>
  <implementationNotes>Implemented: engine/warnings.ts (groupNotRecorded).</implementationNotes>
</req>

### FR-TRNS-0121 Skill names without plugin namespace

<req id="FR-TRNS-0121" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0082"
     implementation="Implemented">
  <title>One name per skill in loaded and available lists</title>
  <statement>Loaded and available skill names in aggregates and the `skill` facet SHALL drop a plugin namespace (`rosetta:hitl` → `hitl`), so a Skill call and a read of the skill's `SKILL.md` count under one name. Skills of two plugins with the same name SHALL count as one.</statement>
  <rationale>Eval 2026-12-08 (Claude): facet `skill` listed `reverse-engineering` 13 and `rosetta:reverse-engineering` 2, `subagent-directives` 13 and `rosetta:subagent-directives` 6.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0121.AC1" ears="event" when="a Skill call names rosetta:hitl and a Read loads /p/skills/hitl/SKILL.md" system="extract" shall="list skill hitl loaded with count 2"/>
  </acceptance>
  <implementationNotes>Implemented: engine/aggregates.ts (bareSkill).</implementationNotes>
</req>

### FR-TRNS-0122 Call-filtered matching

<req id="FR-TRNS-0122" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0096, FR-TRNS-0097"
     implementation="Implemented">
  <title>With a tool or call role, the query matches the call and its result</title>
  <statement>When lookup or a probe gives `tool`, a call role (FR-TRNS-0052) or one of the event roles `failed_call`, `rejected_call`, `skill_load`, `spawn_call`, the query SHALL match only the non-empty strings under the fields `input`, `arguments`, `output` and `content` (tried in that order, `type`, `id`, `tool_use_id` and `call_id` leaves excepted); an entry with no non-empty such string SHALL be matched on all its strings. The snippet SHALL come from the matched field. Entry roles SHALL match the whole entry as before.</statement>
  <rationale>Eval 2026-12-08 (Claude): `lookup . --regex --role spawn_call` returned `message.model` for every match; a `hitl` probe with role skill_load counted the orchestration Skill call too, through its `attributionSkill` metadata.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0122.AC1" ears="event" when="a Skill call for rosetta:orchestration carries attributionSkill rosetta:hitl" system="lookup with query hitl and role skill_load" shall="not match that call"/>
    <criteria id="FR-TRNS-0122.AC2" ears="event" when="lookup runs `.` as a regex with role spawn_call on an Agent call" system="lookup" shall="give the snippet of `message.content[].input.description`"/>
  </acceptance>
  <implementationNotes>Implemented: engine/search.ts (callFiltered, callFieldOf), lookup.ts, engine/probe-sink.ts.</implementationNotes>
</req>

### FR-TRNS-0123 Event role file_write

<req id="FR-TRNS-0123" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0080, FR-TRNS-0081, FR-TRNS-0096, FR-TRNS-0097"
     implementation="Implemented">
  <title>Writes by any method for lookup and probes</title>
  <statement>lookup and probes SHALL accept the event role `file_write`: entries with a file artifact of op write, append, edit or create by any method (native, format, patch, shell heuristic such as `>`, heredoc, tee, `sed -i`). With this role the query SHALL match the written paths, reported under field `written`. Interpreter writes (FR-TRNS-0078) SHALL NOT count.</statement>
  <rationale>Eval 2026-12-08 (Claude): a `tool: Write` probe failed although the state file was written by a Bash heredoc.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0123.AC1" ears="event" when="a Bash call writes agents/state.md through a heredoc" system="a probe with role file_write and pattern agents/state.md" shall="count 1, while a probe with tool Write counts 0"/>
  </acceptance>
  <implementationNotes>Implemented: probes.ts, engine/entry-filter.ts (written), engine/probe-sink.ts, engine/search.ts (firstOf), lookup.ts.</implementationNotes>
</req>

### FR-TRNS-0124 Regex flags and small lookup errors

<req id="FR-TRNS-0124" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Should" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0096, FR-TRNS-0097, FR-TRNS-0099"
     implementation="Implemented">
  <title>`(?i)` in a regex; invalid_regex and invalid_probe without help</title>
  <statement>A regular expression (lookup `regex`, probe `regex`) SHALL be JavaScript syntax; a leading group of the flags `i`, `s`, `m` (`(?i)`, `(?is)`) SHALL set those flags. `invalid_regex` and `invalid_probe` SHALL be returned without help attached (their detail names the problem).</statement>
  <rationale>Eval 2026-12-08: `(?i)` was rejected in both runtimes, and the error carried the whole help (about 15 KB) into the caller's context.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0124.AC1" ears="event" when="a regex query is `(?i)wait TIMED`" system="lookup" shall="match `Wait timed out`"/>
    <criteria id="FR-TRNS-0124.AC2" ears="unwanted" if="a probe holds an invalid regex" system="lookup" shall="return invalid_probe with no help"/>
  </acceptance>
  <implementationNotes>Implemented: engine/search.ts (compileQuery), index.ts, probes.ts, errors.ts, help-content.ts.</implementationNotes>
</req>

### FR-TRNS-0125 Count-only lookup

<req id="FR-TRNS-0125" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Could" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0003, FR-TRNS-0096"
     implementation="Implemented">
  <title>`max_matches` 0 returns the total only</title>
  <statement>lookup SHALL accept `max_matches` 0 and then return `total` and an empty `matches` list, with no `next_offset`.</statement>
  <rationale>Eval 2026-12-08 (Codex): no count-only lookup; the caller read `total` through `--max-matches 1`.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0125.AC1" ears="event" when="two entries match and max_matches is 0" system="lookup" shall="return total 2 and no match"/>
  </acceptance>
  <implementationNotes>Implemented: params.ts (min0), help-content.ts.</implementationNotes>
</req>

### FR-TRNS-0126 Nested Claude subagents linked from the transcript

<req id="FR-TRNS-0126" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-09"
     depends="FR-TRNS-0050, FR-TRNS-0110"
     implementation="Implemented">
  <title>Link a nested subagent by the `agentId:` line of its spawn result</title>
  <statement>For claude, the result of an Agent or Task call that carries no `toolUseResult.agentId` SHALL link the child named on an `agentId: <id>` line of its text, without `include_subagent_meta`. The line SHALL link only a result of a spawn call.</statement>
  <rationale>Eval 2026-12-09 (Claude, run 2): the 15 nested threads spawned by architects were `unlinked_thread` and listed under main unless `--include-subagent-meta` was given; their spawn results hold no `toolUseResult`, only the text line `agentId: …`.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0126.AC1" ears="event" when="a subagent's Agent call result has no toolUseResult and its text holds `agentId: ab22`" system="extract" shall="give thread ab22 that subagent as parent and no unlinked_thread warning"/>
  </acceptance>
  <implementationNotes>Implemented: dialects/claude-facts.ts, dialects/claude-state.ts, tables/claude.ts (subagent_link text).</implementationNotes>
</req>

## Session Census

Requested by the user on 2026-12-24; the unit texts are AI-authored; the user approved them on 2026-12-25.

### FR-TRNS-0130 stats, the census of a session

<req id="FR-TRNS-0130" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0001, FR-TRNS-0030, FR-TRNS-0070, FR-TRNS-0100"
     implementation="Implemented">
  <title>stats, the census of a session</title>
  <statement>`stats` SHALL return, in one call, the objects `session`, `totals` and `time` and one table per category: `attention` (FR-TRNS-0137), `threads`, `roles`, `models`, `prompts`, `tools`, `mcp`, `shell`, `skills`, `hooks`, `context_sources`, `instructions`, `context_growth`, `context_jumps`, `cache_rewrites`, `waits`, `largest_texts`, `largest_inputs`, `repeats`, `shared_texts`, `files`, `errors`, `records`, `names_offered`, `fields`. A table SHALL be `{total, cols, rows, more?}`: `total` counts every row, `rows` hold the most important ones first, `more` names the options of the stats call that shows the rows after them. A table with no row SHALL be left out and named in `empty`; a column no row fills SHALL be left out (not recorded, never 0). `threads` SHALL hold one row per thread: alias, id, parent, role, title, model, characters of the prompt that started it, start and span (a subagent from its first model call), model calls, tool calls, failed calls, first, last and peak context, summed input, output, characters of the inputs of calls that write files, repeated characters, ref of the last text. `title` SHALL be the description, title or name in the input of the call that spawned the thread, else the first words of its first prompt. `prompts` SHALL list the prompts of the main thread, or of the threads named by `area`, each with the ref of the last assistant text before it. A field of `totals` that the extract section `stats` also gives SHALL come from the same count and carry the same name. `time.longest_gaps` SHALL be measured against the latest time seen, so a record that carries an older time opens no gap. Rows SHALL be added table by table in rounds while the result fits `budget_bytes`, so no table starves another. `sections` SHALL limit the call to the named objects and tables; such a call SHALL leave out `how_to_read`, `next` and the not_recorded warnings. `offset` SHALL skip rows of each selected table; an `offset` past the last row of all of them SHALL return `invalid_parameter`. `area` SHALL limit every count to the area; titles SHALL still be found outside it. Copied history SHALL not be counted (FR-TRNS-0051).</statement>
  <rationale>User: "I see at least one new subcommand: stats (which covers overall: all things that happen (time, model, tokens input, tokens output, waits,etc) per each category (unique subagents by their ids with their names/title/summary/responsibility, skills, mcps, messages, tool calls per tool, all those hooks per hook, etc. - entire operating environment and entire suite of things ...) for initial orientation". Inferred: the table list, the table shape, the row rounds and the defaults. Tables of columns and rows hold about twice the rows of objects in the same bytes.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0130.AC1" ears="event" when="stats runs on a Claude session with one subagent spawned with description `Blind grader one`" system="stats" shall="give a threads row with that id, title, role, model and token sums"/>
    <criteria id="FR-TRNS-0130.AC2" ears="event" when="stats and extract --sections stats run on one session" system="stats" shall="give equal values for every field both return"/>
    <criteria id="FR-TRNS-0130.AC3" ears="event" when="a session has 400 tools" system="stats" shall="stay at or under budget_bytes, give total 400, and reach every tool once by following `more`"/>
    <criteria id="FR-TRNS-0130.AC4" ears="unwanted" if="offset is 400 on a table of 400 rows" system="the transcript command" shall="return invalid_parameter"/>
    <criteria id="FR-TRNS-0130.AC5" ears="event" when="area names one subagent" system="stats" shall="count only that thread and still give its title"/>
    <criteria id="FR-TRNS-0130.AC6" ears="event" when="a queued message carries a time older than the record before it" system="stats" shall="report no gap for it"/>
  </acceptance>
  <implementationNotes>Implemented: stats.ts, engine/census/census.ts, engine/census/tables.ts, engine/census/fit.ts; extract.ts:openOverview; engine/collect.ts, engine/diag/index.ts, engine/run.ts (`census`).</implementationNotes>
</req>

### FR-TRNS-0131 Census taken from the records

<req id="FR-TRNS-0131" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130, FR-TRNS-0037"
     implementation="Implemented">
  <title>Census taken from the records</title>
  <statement>What appears in the census SHALL come from the records, not from a list of names. A tool, MCP server, hook, skill, shell command, record type, attachment type, field or list of names that no table of the code lists SHALL appear under its own name. `records` SHALL count every record by its discriminator values, with `in_format_table` `no` for a value the format table does not list; stats SHALL NOT repeat these as unknown_type warnings. `fields` SHALL list every field path up to 3 levels deep with the records holding it and its values: up to 12 distinct values of at most 60 characters with counts, else what the field holds (number with range, time, id, text, list, varies). `names_offered` SHALL list every list of names in records that are neither call data nor model text (tools, skills, servers, agent types offered to the model).</statement>
  <rationale>User: "including types of records in the session log - not only data but also metadata"; "If it is possible to extract all that directly from sessions - it is the best (so that new tools/capabilities will arrive)". Inferred: the limits. No list of known fields exists, so a new field is listed but not marked as new.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0131.AC1" ears="event" when="a session holds a tool, an MCP server, a hook event, a record type, an attachment type, a field and a list of names unknown to the code" system="stats" shall="list each under its own name, with no code change"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/inventory.ts, engine/census/census.ts. A record type that a dialect gives no facts for still reaches `records`; what it adds to the context is counted only where the record holds the text the model got (Claude `rendered`).</implementationNotes>
</req>

### FR-TRNS-0132 What filled the context

<req id="FR-TRNS-0132" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130, FR-TRNS-0068"
     implementation="Implemented">
  <title>What filled the context</title>
  <statement>`context_sources` SHALL count, per source, the texts that entered the context, their characters, the characters the thread already had (FR-TRNS-0133) and `tokens_est`. Sources SHALL be: `result:<tool>`, `prompt`, `injected:<kind>`, `attachment:<type>`, messages of other agents, hook context, what the model wrote itself, and what the first call holds beyond the texts of the log (system prompt, tool schemas). The texts before the first call SHALL be taken at 4 characters per token. The growth between two model calls of a thread SHALL be measured from their contexts; what the previous call put out SHALL be taken off first, and the rest SHALL be split over the texts between the two calls in proportion to their characters, as an estimate. `input_est` SHALL sum the tokens of a source over every model call that still held them, a smaller context shrinking all sources alike, so the sources of a thread add up to its input; `input_share` is its share. `instructions` SHALL give the same per instruction: a loaded skill, a rule file, hook context, an agent definition, or a skill or rule file read by a call. `context_growth` SHALL give per thread a timeline of at most 10 samples, the summed input and the compactions. `context_jumps` SHALL list each increase with the largest text before it. `cache_rewrites` SHALL list each call that wrote at least half of its context and at least 20,000 tokens to the cache and read less than half of the context before it from the cache, the first call of a thread excepted, with its time, the seconds since the last record of the previous model call, and that call. `largest_texts` and `largest_inputs` SHALL list the largest texts the model got and the largest call inputs it wrote. `models` SHALL give the one-hour part of cache writes where the format records it.</statement>
  <rationale>An agent that analysed about 35 sessions wrote its own scripts for these questions. The command serves an agent that makes instructions cheaper and better: `input_est` leads from an expensive session to the instruction or behavior that caused it, since a text is paid again by every later call. Inferred: every rule and limit of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0132.AC1" ears="event" when="the context grows by 500 tokens, the previous call put out 100, and one tool result lies between" system="stats" shall="give 400 as tokens_est of that result source"/>
    <criteria id="FR-TRNS-0132.AC2" ears="event" when="a call writes 31,200 of its 31,210 context tokens to the cache 570 s after the previous call" system="stats" shall="list it in cache_rewrites with 570 and that call"/>
    <criteria id="FR-TRNS-0132.AC3" ears="event" when="the format records output tokens only" system="stats" shall="leave out the input and context columns"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/context-use.ts, dialects/context-text.ts (which texts enter the context, per dialect).</implementationNotes>
</req>

### FR-TRNS-0133 Duplicated content

<req id="FR-TRNS-0133" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130"
     implementation="Implemented">
  <title>Duplicated content</title>
  <statement>Texts that enter one thread SHALL be compared line by line (lines of 20 characters or more; a line over 400 characters in sentences) with every earlier text of the thread; the characters found again SHALL be `repeated_chars` of the thread, of the source and of `totals`. A line repeated inside one text SHALL not count. `repeats` SHALL list passages of 200 characters or more: lines that came first, last and equally often together, with the times, the characters of one copy, both sources, first and last ref and the first words. `shared_texts` SHALL list one text of 500 characters or more given whole to more than one thread. When a thread holds more distinct lines than are kept (200,000), an `anomaly` warning SHALL say that the values are lower bounds.</statement>
  <rationale>User: "Plus those duplicates (if we can address with cli)". Comparing lines finds the same table inside a different output and a fixed wrapper around different reports. Not found: reworded or cut copies, the same content in another format (line numbers added), lines under 20 characters, images. Inferred: every rule and limit of the statement.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0133.AC1" ears="event" when="one tool output is printed again inside a second output" system="stats" shall="list one repeat with times 2 and the characters of the table"/>
    <criteria id="FR-TRNS-0133.AC2" ears="event" when="three messages carry the same wrapper around different reports" system="stats" shall="list the wrapper once with times 3 and no report"/>
    <criteria id="FR-TRNS-0133.AC3" ears="event" when="a subagent reads a file the main thread printed" system="stats" shall="list the text in shared_texts with threads 2"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/repeats.ts.</implementationNotes>
</req>

### FR-TRNS-0134 Waits

<req id="FR-TRNS-0134" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130, FR-TRNS-0052"
     implementation="Implemented">
  <title>Waits</title>
  <statement>`waits` SHALL sum, per tool and call role `wait` or `sleep` (FR-TRNS-0052), the calls, the seconds between call and result, the longest, the timeouts and the result characters. In stats a shell call SHALL take its role, and its row of `shell`, from the first command that does work: `cd`, `export`, `set`, `source`, assignments and comments before it are skipped, and a loop that sleeps is `sleep`. `shell` SHALL also give, per command, the calls that run it anywhere in the line and their whole time, which is the time of tests and builds; heredoc bodies and quoted text are no commands. `context_growth` SHALL give per thread the model calls whose calls were all waits, and their summed input.</statement>
  <rationale>User names "waits". Inferred: the rule for the first working command; `cd x; sleep 60` is a wait, though extract `polling_calls`, unchanged, does not count it.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0134.AC1" ears="event" when="a Bash call runs `cd /work; sleep 170; cat out.txt` for 170 s" system="stats" shall="count one sleep wait with blocked_s 170 and one wait-only model call"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/census.ts (workVerb), engine/census/context-use.ts.</implementationNotes>
</req>

### FR-TRNS-0135 stats first, then summary, then digging

<req id="FR-TRNS-0135" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130, FR-TRNS-0056, FR-TRNS-0100"
     implementation="Implemented">
  <title>stats first, then summary, then digging</title>
  <statement>The command list, the command help and the MCP tool description SHALL tell the caller to start with `stats`. The help SHALL give the order stats, extract, lookup and dig in `first_call`, placed before the inputs, and list `stats` as the first subcommand. A stats result without `sections` SHALL give in `next` the calls that go deeper, with the agent, path, area and codex_root of the call filled in. The subcommand SHALL call its counts `totals`. The extract section `stats` SHALL keep its name and content; the help SHALL describe it as the counts of the subcommand, and `first_call` SHALL NOT name it alone.</statement>
  <rationale>User: "Make AI to use stats first, then summary, then digging"; "make it be constructive not destructive", so calls that work today keep working. Inferred: the wording.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0135.AC1" ears="event" when="a caller reads only the help" system="the help payload" shall="name the subcommand stats as the first call"/>
    <criteria id="FR-TRNS-0135.AC2" ears="event" when="extract runs with sections stats" system="extract" shall="return the section stats as before"/>
  </acceptance>
  <implementationNotes>Implemented: help-content.ts, stats.ts (`next`).</implementationNotes>
</req>

### FR-TRNS-0136 Probe not exercised

<req id="FR-TRNS-0136" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0098"
     implementation="Implemented">
  <title>Probe not exercised</title>
  <statement>A row of a probe that passes while its own `area` holds no entry of the session SHALL carry `not_exercised` true and a reason; its verdict SHALL stay `pass`. `probe_summary` SHALL count such rows under `not_exercised` when there is one.</statement>
  <rationale>A `max` 0 probe on a missing thread passes though nothing was checked. The verdict stays, so callers that read it today see no change.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0136.AC1" ears="event" when="a probe has max 0 and an area naming a thread the session does not have" system="lookup" shall="return pass with not_exercised true and probe_summary.not_exercised 1"/>
  </acceptance>
  <implementationNotes>Implemented: engine/probe-sink.ts.</implementationNotes>
</req>

### FR-TRNS-0137 What needs attention

<req id="FR-TRNS-0137" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130, FR-TRNS-0132, FR-TRNS-0133, FR-TRNS-0134"
     implementation="Implemented">
  <title>What needs attention</title>
  <statement>`attention` SHALL be the first table and SHALL list, each with count, size, first ref and the table to read: subagents that wrote records after the last record of the main thread; model calls that only waited, with the context they replayed; cache rewrites after 300 s or more; text a thread got again; files read by several threads. A line SHALL be given only when it applies. The lines are heuristics and SHALL say what else can explain them.</statement>
  <rationale>An agent that analysed about 38 sessions found by accident that a main thread ended while a subagent was working, which had destroyed three runs.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0137.AC1" ears="event" when="a subagent writes a record 5,000 s after the last record of the main thread" system="stats" shall="list it first in attention and name a still running session as the other explanation"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/tables.ts (attention).</implementationNotes>
</req>

### FR-TRNS-0138 Tables on request and text form

<req id="FR-TRNS-0138" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130, FR-TRNS-0067"
     implementation="Implemented">
  <title>Tables on request and text form</title>
  <statement>stats SHALL give these tables only when `sections` names them, and `next` SHALL name them: `timeline` (prompts, model texts, calls and failed results in time order, one line of at most 160 characters each), `responses` (one row per model response: model, input, cache read, cache write with its one-hour part, output) and `agent_prompts` (the text of every spawn prompt and message sent to another agent, cut at 8,000 characters with the way to read the rest, and the thread it started). `format` `text` SHALL return the same rows and paging as `{format, text}`, one line per row with cells separated by ` | `, which the CLI prints as it is; the default SHALL stay `json`. Another value SHALL return `invalid_parameter`.</statement>
  <rationale>From an agent that wrote its own scripts for them. User: "instead of replacing paged json, it could add additional output format". Prices differ by response (one-hour cache writes, steps at a context size), so thread totals cannot give a correct price; `responses` holds what a caller needs. The command gives no cost (FR-TRNS-0067); `token_classes` holds the sums (FR-TRNS-0141).</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0138.AC1" ears="event" when="sections names responses" system="stats" shall="return rows whose token classes add up to totals.tokens"/>
    <criteria id="FR-TRNS-0138.AC2" ears="event" when="format is text" system="stats" shall="return a line per row shown in the JSON form of the same call"/>
    <criteria id="FR-TRNS-0138.AC3" ears="event" when="stats runs without sections" system="stats" shall="leave these tables out"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/census.ts, engine/census/tables.ts, engine/census/text.ts, stats.ts, frontends/cli.ts:writeResult.</implementationNotes>
</req>

### FR-TRNS-0139 lookup of any kind of thing

<req id="FR-TRNS-0139" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="business"
     source="User"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0095, FR-TRNS-0130, FR-TRNS-0131"
     implementation="Implemented">
  <title>lookup of any kind of thing</title>
  <statement>lookup SHALL accept `what`, a list of kinds: `prompt`, `text`, `tool`, `mcp`, `spawn`, `wait`, `result`, `error`, `injected`, `skill`, `hook`, `message`, `file`, `response`, `compaction`, `intervention`, `record`, and `all` (the kinds that tell the story once). `kind:name` SHALL keep the things with that name, case ignored, `*` standing for any text; a thing SHALL answer to every name the log gives it: a call to its tool, MCP server, every shell command of its line, subagent title and role; a file to its path and file name; a record to its type and subtype, known to the code or not. With `what`, `query` SHALL be optional and SHALL match the whole content (the whole input of a call), `area` SHALL limit as elsewhere, `since` and `until` SHALL take seconds from the session start, a UTC clock time, an ISO time or a ref, and `last` SHALL keep the last n. The result SHALL be a table in time order, one row per thing: ref, time, kind, name, seconds, characters in and out, failed, token classes, and `width` characters of text (default 160; above 400 line breaks are kept; a query match beyond the width is shown with its surroundings). `total`, `by` (per kind), `sums` and `by_thread` SHALL cover every match, shown or not. Rows SHALL page through `next_offset` under the output ceiling (FR-TRNS-0100); `format` `text` SHALL print them as lines (FR-TRNS-0138). `kind`, `tool`, `role` and `probes` beside `what`, and `format`, `width`, `last`, `since` and `until` without it, SHALL return `invalid_parameter`; so SHALL an unknown kind, naming the valid ones. lookup without `what` SHALL be unchanged.</statement>
  <rationale>User: "generalize those (hypothetical example: instead of only tool lookup script - it can make a subcommand to lookup anything with parameter telling what tool|skill|message|etc)". An agent read its sessions with an own script, one line per entry, usually only the last lines, texts, subagent calls and errors, and very wide for prompts. Extending lookup keeps one way to search. Inferred: the kinds, names, options and limits.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0139.AC1" ears="event" when="what is `tool:npm` and a Bash call runs `cd /w &amp;&amp; npm test`" system="lookup" shall="return that call with its seconds, sizes and failure"/>
    <criteria id="FR-TRNS-0139.AC2" ears="event" when="what is `record:future-record`, a type unknown to the code" system="lookup" shall="return those records"/>
    <criteria id="FR-TRNS-0139.AC3" ears="event" when="what is response and until is a ref" system="lookup" shall="sum the token classes of the responses up to the time of that entry, in all and per thread"/>
    <criteria id="FR-TRNS-0139.AC4" ears="event" when="what is spawn and width is 9000" system="lookup" shall="return the whole brief with its line breaks"/>
    <criteria id="FR-TRNS-0139.AC5" ears="unwanted" if="what names an unknown kind" system="the transcript command" shall="return invalid_parameter naming the kinds"/>
  </acceptance>
  <implementationNotes>Implemented: lookup-what.ts, engine/census/events.ts, engine/census/name-test.ts, engine/census/census.ts (event), index.ts (checks).</implementationNotes>
</req>

### FR-TRNS-0140 stats over several sessions

<req id="FR-TRNS-0140" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0130"
     implementation="Implemented">
  <title>stats over several sessions</title>
  <statement>stats SHALL accept `also`, further session files separated by commas, each read with the agent of the call or with the one named in front (`codex:/path`). The result SHALL be the table `sessions`, one row per session: number, path without the folder all share (`folder`), agent, models, start, wall time, wait for the user, threads, subagents that wrote after the last record of the main thread, prompts, model calls, tool calls, failed calls, token classes, peak context, input of wait-only calls, characters written to files, first words of the last text of the main thread. `sections` MAY name any table of stats; its rows SHALL carry the session number in front. A session that cannot be read SHALL keep its row with the error. `--sections sessions` without `also` SHALL give the row of the one session. Objects (`session`, `totals`, `time`) SHALL be refused here with `invalid_parameter`.</statement>
  <rationale>An agent called its own script more than 50 times to get one line per run and joined the runs by hand.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0140.AC1" ears="event" when="also names a Codex session and a missing file" system="stats" shall="return three rows, the last with path_not_found"/>
    <criteria id="FR-TRNS-0140.AC2" ears="event" when="sections is tools and also names one session" system="stats" shall="return the tool rows of both with the session number in front"/>
  </acceptance>
  <implementationNotes>Implemented: sessions.ts, stats.ts (analyze).</implementationNotes>
</req>

### FR-TRNS-0141 Token classes ready for prices

<req id="FR-TRNS-0141" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0067, FR-TRNS-0138"
     implementation="Implemented">
  <title>Token classes per thread, model and context step</title>
  <statement>stats SHALL give the table `token_classes` when `sections` names it: one row per thread, model and context step with the number of responses, input, cache read, cache write, its one-hour part and output. `context_steps` SHALL list the context sizes at which the caller's prices change; a response SHALL count in the row of the highest step its context reaches (0 without steps). A step that is no positive integer SHALL return `invalid_parameter`. `lookup --what response` SHALL sum the classes per thread and model. The command SHALL compute no cost (FR-TRNS-0067).</statement>
  <rationale>User (FR-TRNS-0067): "Tokens only. No cost or prices in the tool." An agent asked for dollars; a cost from thread totals was 0.53 where the true one was 0.85, because one-hour cache writes and large contexts have prices of their own. These rows are what an exact figure needs: the caller multiplies and adds.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0141.AC1" ears="event" when="context_steps is 3200 and responses of one model have contexts of 3,000 and 3,500 tokens" system="stats" shall="give two rows, from_context 0 and 3200"/>
    <criteria id="FR-TRNS-0141.AC2" ears="event" when="the rows of a session are added up" system="stats" shall="equal the token totals of the session"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/census.ts (classes), engine/census/tables.ts, lookup-what.ts (by_thread). Checked on 31 recorded Claude Code runs: the rows times the prices give the total the CLI reported for each run.</implementationNotes>
</req>

### FR-TRNS-0142 State of every thread

<req id="FR-TRNS-0142" type="FR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-25"
     depends="FR-TRNS-0138"
     implementation="Implemented">
  <title>State of every thread</title>
  <statement>stats SHALL give the table `thread_state` when `sections` names it: per thread the title, whether its spawn call asked for the background, the token classes of its first model call, model, tool and waiting time, the time and ref of its last sign of life with its first words, and the seconds from there to the last record of the session.</statement>
  <rationale>Asked with inline commands by an agent that analysed about 38 sessions: what is the fixed start cost, is a worker still alive, which subagents were started in the background.</rationale>
  <acceptance>
    <criteria id="FR-TRNS-0142.AC1" ears="event" when="a subagent writes its last record 144 s after main wrote its own" system="stats" shall="give main silent_s_at_end 144 and the subagent 0"/>
  </acceptance>
  <implementationNotes>Implemented: engine/census/tables.ts (thread_state).</implementationNotes>
</req>

## Non-Functional

### NFR-TRNS-0001 Read-only

<req id="NFR-TRNS-0001" type="NFR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     depends="NFR-SEC-0001"
     implementation="Implemented">
  <title>Session stores never modified</title>
  <statement>The command SHALL NOT create, modify, take a write lock on, or delete any file or database among the session's files, under the Codex store root, or at `sqlite_path`. SQLite SHALL be opened read-only; the shared read lock SQLite takes for a read-only connection is permitted.</statement>
  <rationale>Stores belong to running agents; a write could corrupt a live session.</rationale>
  <acceptance>
    <criteria id="NFR-TRNS-0001.AC1" ears="event" when="extract, dig and lookup run over a copied store with every include switch on" system="the transcript command" shall="leave every file's bytes and modification time unchanged"/>
  </acceptance>
  <implementationNotes>Implemented: session/line-reader.ts (read-only opens), session/sqlite.ts:openMode. Exception: when a WAL database is opened read-only with both `-wal` and `-shm` present, SQLite can rewrite the `-shm` file (measured; the main file and `-wal` stay unchanged), so AC1 does not hold for that case; a WAL database with neither file is opened `immutable=1` and nothing changes.</implementationNotes>
</req>

### NFR-TRNS-0002 Streaming and bounded resources

<req id="NFR-TRNS-0002" type="NFR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Test"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     implementation="Implemented">
  <title>Large sessions processed line by line</title>
  <statement>The command SHALL read JSONL files line by line without loading a whole file into memory; the VS Code `.json` snapshot and replayed `.jsonl` (at most 3.1 MB per file seen [copilot S4 §10]) MAY be held whole. On a synthetic fixture shaped like the largest local Claude session (98 threads, 184 MB: 16.6 MB main plus 167.3 MB subagents [claude §13]), extract SHALL use at most 1.5 times the peak resident memory it uses on a 10-times-smaller fixture of the same shape. Absolute wall-time and memory limits SHALL be set from test-loop measurements on the CI runner and recorded in this unit before approval.</statement>
  <rationale>A 145.0 MB subagent set exists (a local Claude session [claude §13]). Limits are set from measurement in the test loop.</rationale>
  <acceptance>
    <criteria id="NFR-TRNS-0002.AC1" ears="event" when="extract runs on the synthetic 184 MB fixture and on its 18 MB counterpart" system="the transcript command" shall="peak at no more than 1.5 times the smaller run's resident memory"/>
  </acceptance>
  <implementationNotes>ToBeModified: AC1 passes on the measured runs below; no absolute wall-time or memory limits and no CI-runner measurement are recorded (statement, last sentence). The engine sets the V8 flag `--optimize-for-size` once per process at the start of the first engine run (engine/heap-mode.ts, called from `runEngine` in engine/run.ts), so CLI, MCP and every caller of extract, dig and lookup get it; it stays set for the rest of the process. Outputs are unchanged: extract, dig and lookup envelopes on the 18 MB and 184 MB fixtures hash the same with and without the flag. Measured 2026-12-15 (macOS, `tests/perf/*.perf.ts`, full perf suite per run): Node 24.22.1, 5 runs before and 6 after: extract maxRSS ratio 1.779 to 2.255 before, 1.048 to 1.330 after (18 MB run 93.6 to 102.3 MB, 184 MB run 107.3 to 125.2 MB); probes 1.219 to 1.250 before, 1.077 to 1.180 after; dig 1.064 to 1.186 before, 1.005 to 1.137 after; lookup 1.227 to 1.374 before, 1.038 to 1.231 after. Node 26.6.0, 3 runs each: extract 2.043 to 2.097 before, 1.391 to 1.438 after; probes 1.240 to 1.301 before, 1.120 to 1.163 after; dig 1.098 to 1.295 before, 1.008 to 1.058 after; lookup 1.237 to 1.298 before, 1.099 to 1.103 after. Heap checks pass in every run before and after: heap delta with the result kept 3.5 to 4.7 MB (bound 32 MB); sampled peak live heap over idle 8.5 to 8.7 MB (18 MB) and 30.0 to 31.7 MB (184 MB) against 40 MB absolute and 33.3 MB growth. Extract wall time on the 184 MB fixture 1.41 to 1.54 s before, 1.48 to 1.56 s after (one 2.06 s run) on Node 24. Not measured on Node 22 or Linux. Files: session/line-reader.ts (64 KB chunks; a line over 64 MB is skipped, FR-TRNS-0037), dialects/copilot-vscode-replay.ts and copilot-vscode.ts (whole file, permitted), session/sidecars/persisted.ts, engine/heap-mode.ts, engine/run.ts, tests/perf/*.perf.ts. `tests/perf/probes.perf.ts` measures one probe page; the page walk is checked in an unmeasured pass.</implementationNotes>
  <notes>`tests/perf/dig-lookup.perf.ts` and `tests/perf/probes.perf.ts` also gate dig, lookup and probes at a maxRSS ratio of at most 1.5, beyond this extract-only unit. Where the RSS gap came from (measured 2026-12-15, Node 24): live data stays small (peak live heap about 31 MB on the 184 MB run), while the V8 heap spaces grew with the input (new space 128 MB on the 184 MB run against 16 MB on the 18 MB run, measured after the run). Options measured with a scratch child running `cmdExtract` (5 runs each, ratio min to max): no flag 1.70 to 1.86 (Node 24) and 2.07 to 2.15 (Node 26); `--optimize-for-size` set at run time 1.27 to 1.36 and 1.37 to 1.46; `--semi-space-growth-factor=1` set at run time 1.38 to 1.54 and 1.70 to 1.83; both 1.35 to 1.38 and 1.37 to 1.44. `--max-semi-space-size` set at run time has no effect (new space stays 128 MB). A worker thread with `resourceLimits.maxYoungGenerationSizeMb` 4, 8 or 16 gave 1.18 to 1.88 over 2 runs each and adds about 20 MB to both runs. On Node 24.22.1 an unknown flag passed to `v8.setFlagsFromString` prints one line to stderr and the process continues.</notes>
</req>

### NFR-TRNS-0003 Synthetic test fixtures

<req id="NFR-TRNS-0003" type="NFR" level="System" subsystem="transcript"
     ticketId="CTORNDGAIN-1333" classification="technical"
     source="Inferred"
     priority="Must" verification="Inspection"
     status="Approved" approved_by="isolomatov-gd" changed="2026-12-07"
     implementation="Implemented">
  <title>No real session content in the repository</title>
  <statement>Test fixtures committed for this command SHALL be synthetic; real session files SHALL be used only from their local locations and SHALL NOT be copied into the repository.</statement>
  <rationale>Session content can hold secrets and PII (intent constraint).</rationale>
  <acceptance>
    <criteria id="NFR-TRNS-0003.AC1" ears="ubiquitous" system="the transcript test fixtures" shall="contain only synthetic ids, paths and text"/>
  </acceptance>
  <implementationNotes>Implemented: tests/fixtures/transcript/*.ts (synthetic builders and ids), tests/unit/transcript/cross/real-content-scan.test.ts.</implementationNotes>
</req>

### Quality sweep (ISO 25010)

| Bucket | Coverage |
|---|---|
| PERF | NFR-TRNS-0002; startup per NFR-PERF-0001 |
| SEC | NFR-TRNS-0001, NFR-TRNS-0003; no network per NFR-SEC-0001 |
| REL | FR-TRNS-0016, FR-TRNS-0037, FR-TRNS-0043, FR-TRNS-0099 |
| USE | FR-TRNS-0065, FR-TRNS-0071, FR-TRNS-0091; help per FR-HELP-0002 |
| MAIN | FR-TRNS-0031, FR-TRNS-0036 (tables as data) |
| PORT | NFR-PORT-0001 (paths) |
| COMP | No unit. Format versions beyond those scanned are handled only by FR-TRNS-0037. Not confirmed by the user. |
| FUNC | FR units above |
| SAFE | No unit. Not confirmed by the user. |

## Open Questions

None open.

Recorded from the test loop: NFR-TRNS-0002 limits; Codex copy detection (turn_id vs `subagent_history_start_ordinal`); Cursor bubble-to-line key; Claude `queued_command` attachments as prompts (not counted now); Codex `cache_write_input_tokens` relation to `input_tokens`.

## Traceability (intent → units)

| Intent line (U) | Units |
|---|---|
| AI sees clean, compact info about the entire session; subagents have own files | FR-TRNS-0015, 0050, 0060-0065 |
| Original files large, AI misses reading them | FR-TRNS-0034, 0065, 0091, 0100, NFR-TRNS-0002 |
| Every tool output at or under 28,000 characters by design (user, iteration 6) | FR-TRNS-0100 |
| An AI diagnoses harness issues easily and clearly (user, iteration 6) | FR-TRNS-0070, 0075, 0101 |
| Integrated into optimize-harness; generic, no hard-coded phase names | FR-TRNS-0061, 0062, 0063, 0066, 0069, 0073 |
| Name `transcript`; subcommands extract, dig, lookup | FR-TRNS-0001 |
| lookup = search inside one session | FR-TRNS-0095, 0096 |
| All parameters overridable | FR-TRNS-0003 |
| extract inputs: session id, agent; 4 agents | FR-TRNS-0002, 0012 |
| Full path to the main session file, not session id; agent checked against the file; Codex store scanned above the file | FR-TRNS-0012, 0015, 0016, 0017 |
| extract outputs: turns, calls, context, timing, reads/writes, skills, rules, files, tools, hooks, unique entries | FR-TRNS-0040, 0061-0063, 0066, 0068, 0069, 0073, 0080, 0082, 0083 |
| Qualitative info for large fields plus refs | FR-TRNS-0033, 0034 |
| Shell/script heuristics for artifacts, web requests | FR-TRNS-0080, 0081 |
| dig inputs: session, agent, area, level | FR-TRNS-0090, 0092 |
| dig outputs: truncated (e.g. 100 words) or full | FR-TRNS-0034, 0091 |
| Same code at three levels; first extract at a predefined level | FR-TRNS-0030 |
| Enrich known types, large fields dynamically, exclude list per level | FR-TRNS-0031, 0032, 0036, 0039 |
| Report problems explicitly, not repeated | FR-TRNS-0037, 0064 |
| Overview shape; budget about 25 KB | FR-TRNS-0060-0065, 0071, 0072 |
| Budget is a soft target with an uncut part | FR-TRNS-0065, 0071 |
| Copilot v1 stores; not jb, not VS Code transcripts | FR-TRNS-0002 |
| VS Code `.json` is the main transcript; `.jsonl` wins | FR-TRNS-0002, 0012 |
| Cursor JSONL and SQLite read-only; session-level values now | FR-TRNS-0021 |
| Tokens only, no cost | FR-TRNS-0067; FR-TRNS-0141 gives the caller what a price needs |
| Generalize the scripts: look up anything, with a parameter telling what (user, 2026-12-24) | FR-TRNS-0139-0142 |
| Large = >100 words or >1,000 chars; base64 qualitative at every level | FR-TRNS-0032, 0035 |
| Contract in requirements; tables and exclude lists as data in code | FR-TRNS-0031, 0036 |
| CLI + MCP frontends | FR-TRNS-0001 |
| node:sqlite lazy; unavailable with reason; no engines bump | FR-TRNS-0021 |
| Non-JSONL sources controlled by params; JSONL only on by default | FR-TRNS-0020, 0021, 0022, 0023 |
| User-file content is data, not a leak | FR-TRNS-0038 |
| Harness diagnostics proposals P2-P10, cache reuse, assistant text, sections, instruction-text search (`plans/transcript/harness-diagnostics-proposals.md`; Inferred) | FR-TRNS-0052, 0056, 0059, 0075-0079, 0084-0089, 0096 |
| Harness diagnostics P1 probes on lookup (Inferred) | FR-TRNS-0096, 0097, 0098, 0099 |
| Eval fixes 2026-12-09, list B (Codex code-mode collaboration, Claude prompts, polling, failed calls, waits, path classes, warnings, skills, lookup and probes; AI-authored, Approved) | FR-TRNS-0114-0126; amended 0003, 0052, 0066, 0070, 0075, 0077, 0078, 0079, 0096, 0099, 0110 |
| New subcommand stats: census per category, from the records, duplicates; stats first, then summary, then digging (user, 2026-12-24) | FR-TRNS-0130-0135 |
| Additional output format, nothing replaced (user, 2026-12-24) | FR-TRNS-0135, 0138 |
| Review of public session-review guides (coordinator suggestion) | FR-TRNS-0130 (`prompts`, offered skills, written characters), 0136 |
| Requests of an agent that analysed about 38 sessions | FR-TRNS-0132, 0137-0142; the rest in FUTURE.md |
| Specs first; branch shared with others; Process 1-5 | process; no unit |
