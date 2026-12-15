# transcript — Architecture Notes (phase 2, design)

Contract: `docs/REQUIREMENTS/rosettify/TRANSCRIPT.md` (54 units, Approved). Intent: `plans/transcript/transcript-INTENT.md`. Labels: **[F]** fact read in code/docs/probe, **[A]** assumption, **[U]** unverified.

## TLDR

- **Chosen: Option A, canonical facts pipeline.** One engine: read → facts → analyze → render → sink → shape.
- **Dialects.** Five per-store processor files (claude, codex, copilot-cli, copilot-vscode, cursor) turn raw records into agent-neutral `EntryFacts`. The analyzer, renderer and sinks never branch on agent.
- **Tables are data.** Known types, discriminator paths, aliases, exclude and opaque lists, injected kinds, recorded-metric capabilities and shell verbs live in `tables/*.ts`. A new type with an existing role is one table row.
- **Passes per subcommand:**
  - extract = 1 pass, then a structural budget cut;
  - lookup = 1 pass;
  - dig = 2 passes: (1) a scoped analysis index, (2) render in area-item order from recorded byte offsets, stopping at the budget.
- **Memory** is bounded except two small linear structures: compact call records per thread (turn assignment, collapse) and copy keys. Both are about 1-2 MB on the 184 MB shape (about 32k entries, §3.7) [A, to measure in S1].
- **No new dependency.** `node:sqlite` is imported lazily; hashing uses `node:crypto`.
- **Size:** about 8.9k LOC in src and about 9.7k in tests. 5 sequential sessions plus 4 parallel dialect sessions. 12 user decisions (D1-D12), with D2, D3 and D12 blocking.

## 1. Existing code relied on

| Fact | Where |
|---|---|
| [F] Registry is a static Map; add one entry | `src/rosettify/src/registry/index.ts` `registry` |
| [F] `ToolDef` = name, brief, description, inputSchema, outputSchema, cli, mcp, run, helpContent | `registry/types.ts` `ToolDef` |
| [F] All inputs extend one shared `CommandInput`. `query`, `kind` already exist (reuse); others must be added | `registry/types.ts` `CommandInput` |
| [F] `dispatch` = validate → run → help enrich → catch → `internal_error` | `shared/dispatch.ts` `dispatch` |
| [F] `validateInput` checks only `required`, top-level `type`, `enum`, `oneOf`. No `minimum`, no unknown-field rejection | `shared/dispatch.ts` `validateInput` |
| [F] A schema `enum` makes dispatch return its own `field X must be one of` usage error before the delegate | same |
| [F] Envelope helpers `ok`, `err(code, includeHelp)`, `usageErr` | `shared/envelope.ts` |
| [F] File-only pino logger; never stdout/stderr | `shared/logger.ts` `logger` |
| [F] Subcommand routing: no subcommand → `ok(helpContent)`; unknown → `err(..., true)`; `cmd*` per subcommand | `commands/specs/index.ts` `runSpecs` |
| [F] Help = `helpContent` spread, then name/brief/description overlay | `commands/help/index.ts` `runHelp` |
| [F] Flat named-type schema dict; per-subcommand `{input, output}` | `commands/specs/schemas.ts` `specsSubcommandSchemas`, `specsSchemasDict` |
| [F] CLI: data-driven rows → commander subcommands; kebab flags → snake fields; `allowUnknownOption` for free-text positionals; per-command `--help` precheck hard-coded | `frontends/cli.ts` `SPECS_SUB_ROWS`, `registerSpecsSub`, `runCli` |
| [F] MCP is registry-driven; no change needed | `frontends/mcp.ts` `runMcp` |
| [F] Coverage gate 90% lines and branches on `src/**`, excluding bin and frontends | `vitest.config.ts` |
| [F] E2E spawns built `dist/bin/rosettify.js`; rebuild before e2e | `tests/e2e/specs.e2e.test.ts`; `agents/MEMORY.md` |
| [F] A new input touches 6 layers: base type, inputSchema, delegate checks, CLI, MCP, help | `agents/MEMORY.md` "Adding A Command Input Field..." |
| [F] Prefer per-case processor files over a central switch on an identity enum | `agents/MEMORY.md` "Per-Vocabulary Processors..." |
| [F] Node 24 in CI; `@types/node` ships `sqlite.d.ts`; local Node 24.22.1 | `.github/workflows/ci-rosetta-mcp.yml`; probe |
| [F] Node 24.22.1 probe (scratchpad): `require("node:sqlite")` printed no warning. `readOnly` open of a live WAL DB sees WAL rows; db/wal/shm size and mtime unchanged. `file:...?immutable=1` is accepted but ignores un-checkpointed WAL (table invisible) | probe `scratchpad/sqlt/probe.cjs` |
| [U] Node 22.0-22.4 needs a flag for `node:sqlite`; 22.x prints an ExperimentalWarning | not verified |

Consequences for the schema:
- `subcommand` carries `enum: [extract, dig, lookup]` (FR-TRNS-0001.AC1; dispatch then gives AC3's usage error).
- `agent` and `level` carry no enum, so the delegate returns `unsupported_agent` and `invalid_level` (FR-TRNS-0002, 0030).
- Positive numbers are checked in the delegate and return `invalid_parameter` (FR-TRNS-0003).

## 2. Options

### Option A — Canonical facts pipeline with per-dialect processors and data tables (CHOSEN)
- **Dialects.** One file per store: sniff, discover, read entries with positions, and `facts(record)`. Tables as data. An agent-neutral analyzer consumes facts, an agent-neutral renderer consumes raw record plus table, and pluggable sinks consume both.
- **Pros.** One engine visibly. Per-store quirks stay where they belong: Claude `message.id` groups, Codex `token_count` dedupe, VS Code replay, Codex `f<k>l<n>`. Each dialect can be tested alone with synthetic records. Fits the MEMORY processor rule. Streaming is natural.
- **Cons.** `EntryFacts` is a wide type and must stay stable across five dialects. Some lookahead needs per-thread state in dialect or analyzer (§3.3).

### Option B — Declarative per-agent spec interpreted by a generic engine
- **Design.** Per-agent JSON-like spec with path expressions for call id, result, tool, tokens, time and turn rules. No per-agent code.
- **Pros.** Maximum "tables as data"; a single code path.
- **Cons.** The rules are algorithms, not paths: last-record-of-group usage, dedupe on cumulative total change, shutdown sums, mutation-log replay, mixed positions, `<user_query>` tags, copy ownership, `origin`-less fallback. They would need an expression DSL. That means a hidden mini-language, worse errors, harder 90% branch coverage, and over-engineering for five stores. Tables would still be needed for the parts A already makes data.

### Option C — Materialized in-memory entry index plus random-access reads
- **Design.** Pass 1 builds an index of every entry (ref → file, byte offset, length, type, thread, partner, owner, artifacts). All subcommands query it; dig reads raw bytes by offset.
- **Pros.** Item order and dig continuation are trivial; one analysis serves all.
- **Cons.**
  - No persistent cache: no writes near stores (NFR-TRNS-0001), and it is not asked for. So the index is rebuilt on every call and buys nothing across calls.
  - extract still needs full aggregation, and lookup still needs a full value scan, so the index is extra state on top of A's work.
  - Index size is linear but small: about 32k entries × 200-300 B ≈ 6-10 MB on the 184 MB shape [A]. It is not a memory failure, only state with no use.
- C's useful idea, byte offsets for dig, is kept in A (dig pass 1 is C's index restricted to the area).

### Aspect × option

| Aspect | A (chosen) | B interpreter | C index |
|---|---|---|---|
| Layout | §3.1 | `spec/<agent>.json` + `interp/` (paths, expression evaluator) + same session/render/budget modules | same as A + `index/` (build, query) |
| ONE engine | stage chain §3.2; sinks per subcommand | one interpreter feeds the same analyzer | build index once per call; all subcommands query it |
| Dialect boundary | per-store processor file → `EntryFacts` | per-store spec file; stateful rules as DSL ops | same as A (dialects feed the index builder) |
| Tables | `tables/*.ts` data | everything in specs, incl. algorithms | same as A |
| Streaming | line reader, one record in flight | same as A | same reader; entry metadata retained for all entries |
| Refs, threads, copies | physical positions; owner-first order; aliases at output | same rules, expressed in DSL | same as A; partner/owner stored per entry |
| Budget, dig, lookup | structural cut; dig 2-pass from offsets; lookup 1-pass | same as A | cut same as A; dig random-access by offset; lookup scans raw again (index holds no values) |
| CLI | params table → rows | same as A | same as A |
| Testing | fake dialect + per-record dialect tests | DSL evaluator tests + spec fixtures; hard to cover DSL branches | same as A + index tests |

### Scoring (requirements fit / memory / testability / complexity)
- **A:** high / bounded / high / medium.
- **B:** high / bounded / low (DSL) / high.
- **C:** high / bounded but larger / medium / medium.
- **Pruned.** B is dominated by A: same outputs, more machinery. C is A plus a per-call index that buys nothing without a cache. A keeps extract and lookup single-pass and materializes only dig's area.

## 3. Chosen design

### 3.1 Module layout `src/rosettify/src/commands/transcript/`

| Path | Role | Units |
|---|---|---|
| `index.ts` | `transcriptToolDef`, `runTranscript`: route, no-subcommand help, unknown subcommand, required/positive checks, lazy `import()` of engine (startup NFR-PERF-0001) | 0001, 0003, 0090, 0099 |
| `params.ts` | `TRANSCRIPT_PARAMS` table: name, JSON type, default, subcommands, CLI flag/positional, description. Single source for schema, help, CLI rows and defaults | 0003 |
| `schemas.ts` | inputSchema from params; named result types dict. Every nested result shape is its own named type (Descriptor, ThreadRow, TurnRow, CallItem, CollapsedRun, aggregate items, Warning, CutEntry, DigEntry, LookupMatch, ...). dig's `record` is an open object (session content) | 0001, HELP-0002 |
| `help-content.ts` | inputs with defaults, subcommand usage and examples, notes, error/warning codes | 0003.AC3, 0038 |
| `errors.ts` | error codes, warning codes, message templates (no internal ids) | 0099, 0038 |
| `types.ts` | `Ref`, `PhysKey`, `RawEntry`, `EntryFacts`, `Descriptor`, `Warning`, result types | all |
| `extract.ts` / `dig.ts` / `lookup.ts` | `cmdExtract` / `cmdDig` / `cmdLookup`: compose engine stages + sink + shape | 0030, 0060-0072, 0090-0096 |
| `session/resolve.ts` | path_not_found / invalid_path, store rejection, first-record sniff over all dialects, agent_mismatch, not_main_file, `.json`/`.jsonl` twin | 0002, 0012, 0016, 0017 |
| `session/files.ts` | per-dialect discovery driver, head pre-scan, Codex store-root rule, files list with bytes and lines | 0015 |
| `session/line-reader.ts` | byte-offset line splitter over `fs.createReadStream` (`start` offset), CRLF strip, incomplete last line, malformed count. Read-only `r` | 0037, NFR-0001/0002 |
| `session/sidecars.ts` | meta.json, tool-results (inside session folder only), workspace.yaml (minimal flat-YAML reader, no dep), workspace.json | 0022 |
| `session/sqlite.ts` | lazy `node:sqlite`, injected loader for tests, open mode per D3, session-level values, warning capture to log | 0021 |
| `engine/run.ts` | the ONE engine driver: processing order, stage chain, sinks | 0030, 0039 |
| `engine/analyzer.ts` | threads, turns, calls, pairing, failures, tokens, timing, gaps, aggregates, injected inputs, hooks, skills/rules | 0060-0069, 0073, 0082, 0083 |
| `engine/threads.ts` | alias hashing and collision lengthening at output, tree, unlinked | 0041, 0050 |
| `engine/copies.ts` | owner-first copy detection, `copied` marks | 0051 |
| `engine/positions.ts` | position grammar, `PhysKey` comparator | 0040, 0042, 0043 |
| `engine/area.ts` | parse, normalize (string or array, comma/space), alias match by hash prefix, membership, `missing`, `next` | 0072, 0092 |
| `engine/render.ts` | exclude → opaque → large-field per level; omission notes per type | 0031-0035 |
| `engine/measure.ts` | words, chars, lines, items; kind detection | 0032, 0033, 0035 |
| `engine/warnings.ts` | dedupe collector `{code,message,first_ref,count,threads}` | 0037, 0064, 0070 |
| `engine/overview.ts` | builds `ExtractResult` from analyzer state; collapse runs | 0060-0064, 0072 |
| `engine/budget.ts` | 7 cut steps over the structure; `cut` list; `budget_exceeded` | 0065, 0071 |
| `heuristics/shell.ts` | splitter (pipes, `;`, `&&`, `\|\|`, heredoc), verb table lookup | 0081 |
| `heuristics/artifacts.ts` | merge native / patch / format / shell-heuristic artifacts with method and layer; skill/rule file patterns | 0080, 0082 |
| `dialects/types.ts` | `Dialect` interface | 0036 |
| `dialects/{claude,codex,copilot-cli,copilot-vscode,cursor}.ts` | per-store processor | 0012, 0015-0017, 0042, 0050, 0051, 0066, 0068, 0069, 0073 |
| `tables/{claude,codex,copilot,cursor}.ts`, `tables/shell.ts`, `tables/files.ts` | data only | 0031, 0035, 0036, 0070, 0081, 0082 |

Edits outside the folder:
- `registry/index.ts`: one entry.
- `registry/types.ts`: new `CommandInput` fields `path, agent, codex_root, area, level, large_words, large_chars, truncate_words, exclude_add, exclude_remove, budget_bytes, collapse_min, top_n, gap_seconds, include_sqlite, sqlite_path, include_subagent_meta, include_tool_results, include_workspace_meta, regex, max_matches`. `query` and `kind` are reused.
- `frontends/cli.ts`: transcript rows from `TRANSCRIPT_PARAMS` plus a `transcript --help` precheck.
- Docs: `CODEMAP.md`, `README.md`, ARCHITECTURE Rosettify bullet.

### 3.2 Stages (ONE engine) and subcommand matrix

**S0 resolve** → **S1 discover** (files, head pre-scan, thread list, processing order) → **S2 read** (line reader or VS Code replay) → **S3 facts** (dialect) → **S4 analyze** → **S5 render** (exclude → opaque → large-field at level) → **S6 sink** → **S7 shape**.

| Stage | extract | dig pass 1 | dig pass 2 | lookup |
|---|---|---|---|---|
| S0-S1 | yes | yes | reuse | yes |
| S2 | all session files | scoped files (below) | area files, item order, from recorded byte offset | all files (or area + owner-candidate threads) |
| S3 | yes | yes | yes | yes |
| S4 | full | index profile: pairing, copies, thread flags, endpoint `PhysKey`s, byte offsets | none (reads index) | copies, positions, kind |
| S5 | overview, only for values extract emits from a record: turn prompt (0062), spawn arguments (0063), compaction fields (0068). Everything else in extract is counts and refs derived in S4 (0034.AC4) | — | truncated or full | exclude (truncated list ± add/remove) + opaque; no large-field stage (0096) |
| S6 | overview builder | index sink | dig emitter | search matcher |
| S7 | budget cut (0065/0071) | — | stop between entries, first entry whole, `next` (0091) | total + first `max_matches` |

- extract, dig and lookup share S0-S5 code (FR-TRNS-0030, 0039). lookup is a stage combination, not a fourth path.
- Analysis (S3-S4) always sees the raw record. Exclusion and large-field handling exist only in S5 (FR-TRNS-0039.AC1, AC3).
- **dig pass-1 scope**, derived from the lookahead rules below:
  - the threads named in the area;
  - for a Claude subagent thread, `main` plus every subagent thread with an earlier start (owner candidates). The in-area thread is read first to collect its copy keys K; candidates are then scanned for K only;
  - for a Codex fork child, its whole ancestor chain (the owner can be a grandparent when the parent is itself a fork child).
  - A Claude area inside `main` reads only the main file: main is never a copy (FR-TRNS-0051 owner rule).
  - Pass 2 runs once pass 1 is done.

### 3.3 Lookahead rules (where one-record-at-a-time breaks) and their resolution

| Rule | Lookahead | Resolution |
|---|---|---|
| 0066 Claude prompt fallback when no record of the thread has `origin` | thread-wide flag | Collect both candidate sets per thread; choose at thread end. Calls carry positions and are assigned to turns at thread end. dig gets the flag from pass 1 |
| 0068 Claude usage = last record of `message.id` group | group end | Dialect thread state holds the open group; emits a token fact on group change or file end |
| 0068 Codex `token_count` dedupe | previous cumulative total | Dialect thread state; across continuation files per thread |
| 0015/0042 Codex continuation overlap; file index k | file order by first ordinal | The store-wide scan reads the first record of each rollout only (0015). Only for files already selected as the session's, a head read continues to the first `ordinal`. Per-thread seen-ordinal set (ints) |
| 0041 alias length | complete thread set (end of file for inline Copilot threads) | Internal refs are `(nativeThreadId, pos)`. Aliases are formatted at output. Area aliases are matched against the 8-hex hash prefix at thread discovery; an unknown alias errors at end |
| 0051 owner before copy | owner's records | Processing order: main first, then threads by (start, native id); Codex ancestors before descendants. First holder = owner. Claude key `uuid`; Codex key `turn_id`, owning ref = owner thread + same ordinal ([F codex §3]: copies keep parent turn_id/ordinal) |
| 0050 spawn ref is the call, link key on the result | call seen before result | Pairing map callId → call ref; spawn link set when the result arrives. VS Code: whole replayed session in memory |
| 0092 start-after-end across mixed Codex forms | physical keys known after reading | Validated after pass 1 (dig) or at pass end (extract/lookup) |

### 3.4 Key types (shape, not code)

```ts
type PhysKey = [fileIdx: number, line: number, part: number];   // part = -1 for request-level (VS Code)
interface Ref { thread: string /* native id */; pos: string }
interface RawEntry { file: number; line: number; offset: number; pos: string; phys: PhysKey; record: unknown; thread?: string /* inline stores */ }
interface EntryFacts {
  type: string; discriminators: Array<[path: string, value: string]>; role?: Role; thread?: string;
  call?: { id?: string; tool: { raw: string; name: string; ns?: string; layer?: "call" | "item" }; spawn?: SpawnArgs };
  result?: { callId?: string; failed?: { method: "format" | "text-heuristic" }; spawnLink?: string };
  tokens?: { key: string; model?: string; input?: number; cache_read?: number; cache_write?: number; output?: number; reasoning?: number; context?: number };
  time?: { iso: string; offset?: string; approx?: boolean };
  turn?: { start: true; prompt: unknown; origin?: string } | { injected: string };
  copyKey?: string; artifacts?: Artifact[]; hook?: HookFact; skill?: SkillFact; rule?: RuleFact; compaction?: CompactionFact;
  session?: { id?: string; cwd?: string; model?: string; version?: string; effort?: string; role?: string };
}
interface AgentTable {
  discriminatorPaths: string[]; knownTypes: Record<string /*path*/, Record<string /*value*/, Role>>;
  toolAliases: Record<string, string>; exclude: Record<"overview" | "truncated" | "full", string[]>;
  opaquePaths: string[]; injectedKinds: Record<string, string>;
  capabilities: Record<Metric, "recorded" | "not_recorded" | { switch: SwitchName }>;  // 0070, 0023
}
interface Dialect {
  id: "claude" | "codex" | "copilot-cli" | "copilot-vscode" | "cursor"; table: AgentTable;
  sniff(first: unknown, file: string): boolean; mainFileOf?(path: string, first: unknown): string | null;
  discover(main: string, opts): Promise<SessionFiles>;
  read(file: SessionFile, reader: LineReader): AsyncIterable<RawEntry>;
  facts(e: RawEntry, st: ThreadState): EntryFacts[];       // may emit a deferred group fact
  endThread(st: ThreadState): EntryFacts[];
}
interface Descriptor { kind: "text" | "json" | "diff" | "base64" | "binary"; words: number; chars: number; lines: number; items?: number; ref: string }
```

- **Dialect registry.** `agent` maps to its dialects (copilot → [cli, vscode], picked by sniff). This is a map, not a switch over behaviour.
- **dig entry shape.** `{ref, type, role, pair?, tool?, artifacts?, copied?: ownerRef, record: <rendered recorded fields>}`. Enrichment sits beside `record`, so recorded keys are never shadowed or removed (0036). Omission notes appear once per type at result level: `omitted: [{type, path, count}]` (0031).

### 3.5 Rendering (0031-0035)

- `render(value, path, level, ctx)` checks, in order:
  - excluded path (`a.b[].c` syntax, per agent and level, ± add/remove) → drop and count;
  - opaque path, base64 rule or binary rule → descriptor at every level;
  - recurse children first;
  - then measure strings by string, containers over the dense JSON of their rendered children (words over contained strings);
  - large: overview → descriptor; truncated → first `truncate_words` words capped at `large_chars`, or first items, plus left-out counts; full → unchanged.
- One pure module; agent knowledge comes only from the table.

### 3.6 Budget cut (0065, 0071) — structural

- `ExtractResult` holds structured sections: `session`, `threads[]`, `turns{alias: TurnRow[]}`, `gaps`, `aggregates{session, threads}`, `compactions`, `warnings`, `cut[]`, `overflowed`.
- (Superseded: FR-TRNS-0071 now has 8 steps; see SPECS §6.5.) Steps 1-7 are pure functions `(r) → CutEntry | null` on that structure: replace lists by counts, drop subagent turn rows, collapse main turns to ranges (D8), drop refs, and so on.
- After each step, measure `Buffer.byteLength(JSON.stringify(r))` over the whole result field, including `cut` and warnings. Stop when it fits.
- Warnings are never touched (0064).
- Each `CutEntry` names what was removed and the follow-up call: extract with `area` for rows, dig for entries (0071).
- Serialization is used only to measure, never to cut text.

### 3.7 Memory model per pass (NFR-TRNS-0002)

| Held | Bound | Why |
|---|---|---|
| Pre-scan heads per file | O(files) | discovery, format check, order, aliases |
| Read buffer: one 64 KB chunk + current line | largest single line (Codex base64 image lines, MB-size [F codex §11]) | streaming; unavoidable per line |
| Parsed record | one at a time | dropped after S6 |
| Pairing map | open calls only | 0036 |
| Calls per thread (pos, tool id, failed bit, model-call id) | O(calls); about 7k in the largest session [F intent] | turn assignment at thread end, collapse, calls per model call |
| Turn rows, gaps, compactions | O(turns + gaps) | extract output |
| Aggregates | O(distinct artifacts × `top_n` refs) | refs capped at `top_n` at collection time |
| Copy keys, extract and lookup: membership set of Claude uuids from every thread (main included) | O(uuid records): about 32k entries × 73% uuid share ≈ 23k × 72 B ≈ 1.7 MB on the 184 MB shape [A: from profile averages, 769 MB / 123,152 sub lines] | 0051. Fallback: open-addressing `Uint32Array` set of 64-bit hashes (membership only) |
| Copy keys, dig: map key → owning ref, only for the in-area thread's keys K | O(\|K\|) | 0051.AC3 needs the owning ref, not membership |
| Codex turn id → owner thread | O(turns) | 0051 |
| VS Code session | whole (≤ 3.1 MB seen) | allowed by NFR-TRNS-0002 |
| dig pass 1 index | in-area entries with partner/owner only + endpoints + offsets | pass 2 needs cross-record facts |
| dig pass 2 output | ≤ budget + one entry | 0091 |
| lookup | ≤ `max_matches` matches + counter | 0096 |

Two passes for extract were rejected: analysis needs every record and overview render is inline, so a second pass would double I/O for nothing. dig needs two because of item order, the budget stop, and partners that appear after the entry.

### 3.8 CLI and MCP mapping

- **MCP.** One tool `transcript`; named fields per `TRANSCRIPT_PARAMS`; `area`, `exclude_*` as string or string array (`oneOf`).
- **CLI** (D4):
  - `rosettify transcript extract <agent> <path> [--area <items...>]`
  - `rosettify transcript dig <agent> <path> <area...> [--level truncated|full]`
  - `rosettify transcript lookup <agent> <path> <query> [--area <items...>] [--regex] [--kind <t>] [--max-matches <n>]`
- **Common flags.** `--codex-root`, `--large-words`, `--large-chars`, `--truncate-words`, `--exclude-add <paths...>`, `--exclude-remove <paths...>`, `--budget-bytes`, `--collapse-min`, `--top-n`, `--gap-seconds`, `--include-sqlite`, `--sqlite-path`, `--include-subagent-meta`, `--include-tool-results`, `--include-workspace-meta`.
- **Parsing rules.**
  - Lists accept commas and spaces (FR-CLI-0005).
  - Numbers: `Number(x)`, and the raw string is passed when the result is NaN, so dispatch reports the type.
  - lookup uses `allowUnknownOption` so a query starting with `-` passes, as specs `query` does.
- **Rows** are generated from `TRANSCRIPT_PARAMS`, mirroring `registerSpecsSub`. The CLI and MCP build the same input object (0001.AC2).

### 3.9 Testing (NFR-INT-0002, 90% gate, NFR-TRNS-0003)

- **Fixtures.** Synthetic, built by code, not committed blobs: `tests/fixtures/transcript/{claude,codex,copilot,cursor}.ts` builders write into temp dirs, plus a size-parametric Claude-shaped generator for 18/184 MB.
- **Unit tests per module.**
  - Table-driven from each requirement's acceptance criteria (requirement ID in test name or comment only).
  - Engine tested first with a fake test dialect, so analyzer, sinks and budget are covered without real formats.
  - Dialect tests: record-level facts per known type, plus discovery against temp dirs.
  - sqlite: a temp DB created with `node:sqlite` in the test; the absent path goes through an injected loader.
- **Table/code line test.** Clone a table, add a type row with an existing role, and assert no `unknown_type` and the correct role (0036/0031 "data, not code path").
- **E2E** (built binary): CLI and MCP per subcommand, error codes with and without help, CLI vs MCP identical result (0001.AC2), help lists every input with its default (0003.AC3), a leakage test over help, warnings and errors (0038).
- **NFR ratio test.** Peak RSS measured in a child process (the child reports `process.resourceUsage().maxRSS`), not in the vitest worker. Placement per D10.
- **Real sessions** stay out of the repo. The phase-9 loop scores against `agents/TEMP/transcript/oracle-qa/`.

## 4. Unit → module map

| Unit | Module(s) |
|---|---|
| FR-TRNS-0001 | `index.ts`, `schemas.ts`, `registry/index.ts`, `frontends/cli.ts` |
| FR-TRNS-0002 | `session/resolve.ts`, dialect registry |
| FR-TRNS-0003 | `params.ts`, `index.ts`, `help-content.ts` |
| FR-TRNS-0012 | `session/resolve.ts`, `dialects/*` (session id) |
| FR-TRNS-0015 | `session/files.ts`, `dialects/*.discover`, `dialects/codex.ts` (store root, continuation) |
| FR-TRNS-0016 | `session/resolve.ts`, `dialects/*.sniff`, `tables/*` |
| FR-TRNS-0017 | `session/resolve.ts`, `dialects/*.mainFileOf` |
| FR-TRNS-0020 | `session/files.ts`, `index.ts` (switch defaults) |
| FR-TRNS-0021 | `session/sqlite.ts`, `dialects/cursor.ts` |
| FR-TRNS-0022 | `session/sidecars.ts`, `dialects/claude.ts`, `dialects/copilot-*.ts` |
| FR-TRNS-0023 | `tables/*` capabilities, `engine/warnings.ts` |
| FR-TRNS-0030 | `engine/run.ts`, `extract.ts`, `dig.ts`, `lookup.ts` |
| FR-TRNS-0031 | `engine/render.ts`, `tables/*` exclude |
| FR-TRNS-0032 | `engine/measure.ts`, `engine/render.ts` |
| FR-TRNS-0033 | `engine/measure.ts` |
| FR-TRNS-0034 | `engine/render.ts` |
| FR-TRNS-0035 | `engine/measure.ts`, `engine/render.ts`, `tables/*` opaque |
| FR-TRNS-0036 | `dialects/*.facts`, `tables/*` knownTypes/aliases, `engine/analyzer.ts` (pairing) |
| FR-TRNS-0037 | `engine/warnings.ts`, `session/line-reader.ts`, `engine/run.ts` (discriminator check) |
| FR-TRNS-0038 | `errors.ts`, `help-content.ts`, `engine/render.ts` (data untouched) |
| FR-TRNS-0039 | `engine/run.ts` stage order |
| FR-TRNS-0040 | `engine/positions.ts`, `dialects/*.read` |
| FR-TRNS-0041 | `engine/threads.ts` |
| FR-TRNS-0042 | `dialects/*.read`, `engine/positions.ts` |
| FR-TRNS-0043 | `engine/positions.ts` (physical only), `dialects/copilot-vscode.ts` (`stale_refs`) |
| FR-TRNS-0050 | `engine/threads.ts`, `dialects/*` spawn links |
| FR-TRNS-0051 | `engine/copies.ts`, `dialects/claude.ts`, `dialects/codex.ts` (copy keys) |
| FR-TRNS-0060 | `engine/overview.ts` |
| FR-TRNS-0061 | `engine/analyzer.ts`, `engine/overview.ts` |
| FR-TRNS-0062 | `engine/analyzer.ts`, `engine/overview.ts` (collapse), `engine/render.ts` (prompt) |
| FR-TRNS-0063 | `engine/analyzer.ts`, `heuristics/artifacts.ts` |
| FR-TRNS-0064 | `engine/warnings.ts`, `engine/budget.ts` (exempt) |
| FR-TRNS-0065 | `engine/budget.ts` |
| FR-TRNS-0066 | `dialects/*` turn facts, `engine/analyzer.ts` (thread-end assignment), `tables/*` injectedKinds |
| FR-TRNS-0067 | `engine/analyzer.ts`, `engine/overview.ts` (no cost fields), test |
| FR-TRNS-0068 | `dialects/*` token facts, `engine/analyzer.ts` |
| FR-TRNS-0069 | `dialects/*` time facts, `engine/analyzer.ts` (gaps, durations, anomaly) |
| FR-TRNS-0070 | `tables/*` capabilities, `engine/overview.ts` (omit vs 0), `engine/warnings.ts` |
| FR-TRNS-0071 | `engine/budget.ts` |
| FR-TRNS-0072 | `engine/area.ts`, `engine/overview.ts` |
| FR-TRNS-0073 | `dialects/*` failure facts, `engine/analyzer.ts` (per layer) |
| FR-TRNS-0080 | `heuristics/artifacts.ts`, `dialects/*` (native/format/patch inputs) |
| FR-TRNS-0081 | `heuristics/shell.ts`, `tables/shell.ts` |
| FR-TRNS-0082 | `heuristics/artifacts.ts`, `tables/files.ts`, `dialects/*` |
| FR-TRNS-0083 | `dialects/*` hook facts, `engine/analyzer.ts` |
| FR-TRNS-0090 | `index.ts`, `dig.ts` |
| FR-TRNS-0091 | `dig.ts` |
| FR-TRNS-0092 | `engine/area.ts`, `engine/positions.ts` |
| FR-TRNS-0095 | `lookup.ts` |
| FR-TRNS-0096 | `lookup.ts`, `engine/render.ts` (exclude + opaque stages) |
| FR-TRNS-0099 | `errors.ts`, `index.ts` |
| NFR-TRNS-0001 | `session/line-reader.ts` (read-only), `session/sqlite.ts` (D3), test |
| NFR-TRNS-0002 | `session/line-reader.ts`, §3.7, perf test |
| NFR-TRNS-0003 | `tests/fixtures/transcript/*` |

## 5. Top risks

| # | Risk | Mitigation |
|---|---|---|
| 1 | NFR-TRNS-0002 1.5× RSS ratio fails: GC timing, largest line, linear copy-key set | S1 builds the 18/184 MB generator and measures bare read+parse RSS in a child process first. If the bare loop exceeds 1.5×, stop and escalate before building the engine. Refs capped at collection; compact copy-key set fallback |
| 2 | Format drift and unverified semantics (Codex `subagent_history_start_ordinal`, VS Code kind 2 `i`, `cache_write_input_tokens`, Claude `queued_command`) | Tables as data; `unknown_type` per discriminator path; heuristic marks; oracle-qa loop in phase 9 tunes tables without code change |
| 3 | Ref and position edge cases (mixed Codex forms, overlapping continuations, inline Copilot threads, VS Code replay) | Positions from physical location only; `PhysKey` comparator; tests: append lines → refs unchanged (0043.AC1); overlap counted once (0015.AC4) |
| 4 | 90% branch gate across five dialects and heuristics | Engine covered via fake dialect; per-record table-driven dialect tests; no defensive dead branches; sqlite loader injected for the absent path |
| 5 | SQLite on a live 3.2 GB WAL DB versus "SHALL NOT lock" (NFR-TRNS-0001); Node 22.x flag/warning behaviour [U] | D3. Lazy import inside try; a capture of `process.emitWarning` during import routes warnings to the log; test with an injected loader |

Lesser:
- dig reads up to 184 MB twice; the pass-1 scope rule limits it, measured in S2.
- ReDoS from the caller's `regex` over large strings; documented in help notes.
- workspace.yaml without a YAML dependency: minimal reader; failure → `sidecar_unreadable`.

## 6. Size and session split

| Module group | Files | src LOC [A] | test LOC [A] |
|---|---|---|---|
| index, params, schemas (~30 named types), help, errors, types, cmds | 9 | 2,100 | 1,500 (incl. e2e) |
| session/ | 5 | 820 | 900 |
| engine/ | 11 | 2,500 | 2,600 |
| heuristics/ | 2 | 600 | 800 |
| dialects/ | 6 | 1,950 | 2,400 |
| tables/ | 6 | 800 | (covered via dialect tests) |
| fixtures/builders + perf generator | 5 | — | 1,500 |
| cli.ts, registry, CommandInput | 3 edits | 170 | (e2e) |
| **Total** | **~44** | **~8.9k** | **~9.7k** |

Sessions (each ends with typecheck, build, test):

1. **S1 Foundation (sequential).** Types, errors, params, schema/help skeleton, ToolDef, registry, `CommandInput`, CLI/MCP wiring with usage errors, line-reader, measure, render, positions, area parse, warnings, alias hashing. Perf generator and bare-loop RSS check (risk 1 gate).
2. **S2 Engine (after S1).** Freeze `Dialect`/`EntryFacts`. Then run.ts, analyzer, copies, threads, overview, budget, extract/dig/lookup on a fake dialect.
3. **S3 Heuristics (parallel with S2).** shell, artifacts, file patterns.
4. **S4a-d Dialects (parallel, after S2+S3).**
   - a. claude + meta/tool-results;
   - b. codex + store scan, continuation, forks;
   - c. copilot-cli + copilot-vscode + workspace sidecars;
   - d. cursor + sqlite.
   - Each brings its fixture builder and tests.
5. **S5 Integration.** E2E (CLI, MCP, parity), help/leakage, NFR ratio test, coverage closure, docs, version bump.

Then phase 9: real-session loop against oracle-qa.

## 7. Decisions for the user

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Version bump (now 3.3.1) | (a) 3.4.0 minor; (b) 3.3.2 patch (AGENTS.md "prefer patch") | (a): a new public command is a feature under semver |
| D2 | FR-ARCH-0016 amendment is still `Draft` [F ARCH.md]; FR-TRNS-0038 depends on it | approve as written / edit | Approve before S5 (leakage tests encode it) |
| D3 | SQLite open mode vs NFR-TRNS-0001 "SHALL NOT ... lock" | (a) `readOnly`: sees live WAL; no byte/mtime change in probe (writer in the same process, tiny DB); shared read locks are standard SQLite behaviour [U, not probed]; (b) `immutable=1`: no locks, but ignores un-checkpointed WAL (probe: table invisible) so live data is missed; (c) (a) plus amend NFR-TRNS-0001 to "no write locks" | (c) |
| D4 | CLI shape | (a) `transcript <sub> <agent> <path> [area... / query]` + kebab flags; (b) `<path>` with `--agent` | (a) |
| D5 | `exclude_add`/`exclude_remove` shape (table says "per level"; each call has one effective level) | (a) flat path list applied to the call's level (extract overview, dig its level, lookup truncated); (b) object keyed by level | (a) |
| D6 | Area edge cases (0092) | missing range endpoint; mixed Codex start-after-end; VS Code bare request index as range end; copied entry whose owner is outside the area | Open bound + list endpoint under `missing`; validate after reading by physical key; bare `n` as end includes `n.x` parts; report under owning ref |
| D7 | Warnings carried by dig and lookup | (a) only from files read in the call + source warnings; (b) whole session (forces a full read) | (a) |
| D8 | Cut step 4: size of collapsed main-turn ranges (unspecified) | (a) at most `top_n` ranges of consecutive turns; (b) adaptive smallest grouping that fits | (a): deterministic uncut part |
| D9 | No subcommand / required fields in schema | (a) mirror plan/specs: no subcommand → help; required `path`/`agent`/`area` checked by delegate as usage error; (b) schema `required` | (a) |
| D10 | Where the 184 MB ratio test runs | (a) separate opt-in config (`npm run test:perf`) plus a CI job; (b) default `npm test` | (a): keeps the default suite fast |
| D11 | dig budget accounting | (a) whole serialized result incl. warnings, `missing`, `next`; (b) entries only | (a): matches "serialized size" in the requirements preamble |
| D12 | FR-TRNS-0030 says overview-rendered entries "feed the turn call items and aggregates"; FR-TRNS-0039 says aggregates come from the raw record | (a) aggregates, counts and call items from raw (S4); overview render only for values extract emits (§3.2); (b) aggregate over rendered values | (a): (b) breaks 0039.AC1 (heredoc write behind a descriptor) |
