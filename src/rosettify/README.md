# rosettify

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

Unified tool runner for Rosetta with dual CLI/MCP frontend.

## transcript

Reads one AI coding agent session log (`claude`, `codex`, `copilot`, `cursor`) and returns a compact view. `path` is the full path of the session's main file; a session id is not accepted. Output is JSON lines. Usage is in tokens only.

```
npx -y rosettify@latest transcript <stats|extract|dig|lookup> <agent> <path> [options]
npx -y rosettify@latest help transcript
npx -y rosettify@latest help transcript --topic schemas
```

Order of use:

1. `transcript stats claude /path/to/session.jsonl`: the first call. Everything the session holds, counted, in one answer of about 20 KB: subagents with their titles, models and tokens, tools, MCP servers, shell commands, skills, hooks, what filled the context and what each instruction cost, waits, repeated content, files, errors, record types and fields. Unknown tools, hooks and record types appear under their own names. `--area <thread>` limits it to one thread; a table's `more` gives the options that show its next rows.
2. `transcript extract claude /path/to/session.jsonl --sections turns` or `--sections diagnostics --top-n 5`: the summary. A whole-session `extract` of a large session is over 30 KB, so select sections; each `cut` entry names the call that shows it.
3. `transcript lookup claude /path/to/session.jsonl "<text>"`: find refs, then `transcript dig claude /path/to/session.jsonl <alias>:<pos>-<pos>`: read entries; add `--level full` for complete values.

Examples:

```
# stats: the whole session, then every row of two tables, then one thread
transcript stats claude /path/to/session.jsonl
transcript stats claude /path/to/session.jsonl --sections tools,hooks
transcript stats claude /path/to/session.jsonl --area main

# stats: one line per prompt, text, call and error of one thread; the prompts subagents got; tokens of every response
transcript stats claude /path/to/session.jsonl --area main --sections timeline --format text
transcript stats claude /path/to/session.jsonl --sections agent_prompts
transcript stats claude /path/to/session.jsonl --sections responses

# several runs, one row each; then their tokens per thread, model and context size, to multiply by your prices
transcript stats claude /path/to/a.jsonl --also /path/to/b.jsonl,codex:/path/to/c.jsonl --format text
transcript stats claude /path/to/a.jsonl --also /path/to/b.jsonl --sections token_classes --context-steps 100000,272000

# lookup --what: any kind of thing, one line each (kinds, names, times: help transcript --topic what)
transcript lookup claude /path/to/session.jsonl --what text,spawn,error --last 5 --format text
transcript lookup claude /path/to/session.jsonl pkill --what tool
transcript lookup claude /path/to/session.jsonl --what 'file:*.ts'
transcript lookup claude /path/to/session.jsonl --what response --until main:57

# extract: summary, narrowed (its section `stats` holds the counts that the subcommand gives as `totals`)
transcript extract claude /path/to/session.jsonl --sections stats,facets,warnings

# dig: entries main:5 to main:9, complete values
transcript dig claude /path/to/session.jsonl main:5-9 --level full

# lookup: text, then regex limited to one tool
transcript lookup claude /path/to/session.jsonl "git push" --max-matches 10
transcript lookup claude /path/to/session.jsonl "git (push|pull)" --regex --tool Bash

# lookup: probes (a JSON file or an inline JSON list), one verdict per probe
transcript lookup claude /path/to/session.jsonl --probes /path/to/probes.json
```

A probe is `{id, pattern, regex?, tool?, role?, area?, kind?, min?, max?, before? | after?, order_scope?}`. The verdict is `pass`, `fail` or `not_recorded`; `not_exercised` on a passed row means the probe's own `area` holds no entry.

Size: `stats` aims at 20000 bytes, `extract` at 25000 and `dig` at 28000 (`--budget-bytes`). Every output is capped at 28,000 bytes: narrow with `--sections` and `--area`, and use `dig` for detail. When `extract` is over budget it lists each cut with the call that shows it.

MCP: the same inputs as one object, for example `{"subcommand":"dig","agent":"claude","path":"/path/to/session.jsonl","area":"main:5-9","level":"full"}`. CLI flags are kebab-case.

## License

Apache 2.0
