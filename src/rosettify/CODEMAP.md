# Code Map

## src/rosettify/ (root)
Config: package.json, tsconfig.json, tsconfig.build.json, vitest.config.ts, .gitignore, LICENSE, README.md

## src/rosettify/src/bin/
Entry point
- rosettify.ts — shebang, --mcp detection, delegate to runCli/runMcp

## src/rosettify/src/registry/ (2 files)
Tool registry
- types.ts — RunEnvelope, EnrichedEnvelope, RunDelegate, ToolDef, HelpTopLevel, HelpCommandDetail, HelpCommandEntry
- index.ts — registry Map, getToolDef, getCliTools, getMcpTools

## src/rosettify/src/shared/ (5 files)
Shared infrastructure
- constants.ts — size limits, MAX_CONCURRENCY_RETRIES
- envelope.ts — ok(), err(), usageErr() helpers
- logger.ts — pino file-only singleton
- dispatch.ts — validate→run→enrich pipeline + validateInput
- concurrency.ts — readModifyWrite with optimistic retry

## src/rosettify/src/commands/plan/ (8 files)
Plan command implementation
- core.ts — ALL shared types, merge, status, validate, file I/O
- index.ts — planToolDef + runPlan dispatch
- create.ts — cmdCreate
- next.ts — cmdNext
- update-status.ts — cmdUpdateStatus
- show-status.ts — cmdShowStatus
- query.ts — cmdQuery
- upsert.ts — cmdUpsert
- move.ts — cmdMove (reorder a step or phase)
- help-content.ts — planHelpContent object

## src/rosettify/src/commands/help/ (1 file)
Help command
- index.ts — helpToolDef + runHelp + HelpInput

## src/rosettify/src/commands/transcript/
Transcript command (stats, extract, dig, lookup)
- index.ts — transcriptToolDef + run delegate; params.ts, schemas.ts, probe-schemas.ts — inputs and output schemas; errors.ts, types.ts, output-types.ts
- stats.ts, sessions.ts (stats over several sessions), lookup-what.ts (`lookup --what`), extract.ts, dig.ts, lookup.ts, probes.ts — subcommands; help-content.ts — recipe, flags, notes
- dialects/ — one module per agent (claude, codex, copilot-cli, copilot-vscode, cursor) and shared facts/state/content helpers; context-text.ts (text each record brings into the context); types.ts, index.ts
- tables/ — data tables per agent (claude, codex, copilot, cursor), path-classes, files, shell
- session/ — path resolution, file and JSONL reading, SQLite (read-only), sidecars
- engine/ — run, analyzer, overview, threads, turns, stats, aggregates, area parsing and filters, search, render, budget; engine/diag/ — diagnostics (cache, context jumps, event refs, repetition, signatures, output chars)
- engine/census/ — `stats`: census (tools, hooks, skills, waits, files), inventory (record types, fields, name lists), context-use (growth, replay per source, rewrites), text (text form), events (things listed by `lookup --what`), name-test, repeats (duplicated text), tables, fit (rows per budget)
- heuristics/ — shell and artifact heuristics

## src/rosettify/src/frontends/ (2 files)
I/O frontends
- cli.ts — commander 14 wiring, stdout JSON, exit codes
- mcp.ts — MCP Server, StdioServerTransport, tools/list + tools/call

## src/rosettify/tests/fixtures/ (1 file)
Test utilities
- plans.ts — fullPlan(), minimalPlan(), singleStepPlan(), completedPlan(), factories
