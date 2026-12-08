# rosettify

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

Unified tool runner for Rosetta with dual CLI/MCP frontend.

## transcript

Reads one AI coding agent session log (`claude`, `codex`, `copilot`, `cursor`) and returns a compact view. `path` is the full path of the session's main file; a session id is not accepted. Output is JSON lines. Usage is in tokens only.

```
npx -y rosettify@latest transcript <extract|dig|lookup> <agent> <path> [options]
npx -y rosettify@latest help transcript
npx -y rosettify@latest help transcript --topic schemas
```

First-call recipe. A whole-session `extract` of a large session is over 30 KB, so go narrow first:

1. `transcript extract claude /path/to/session.jsonl --sections stats,facets,warnings --top-n 200`: counts, facets (every thread alias is under `thread`), what is not recorded.
2. `transcript extract claude /path/to/session.jsonl --sections threads --area <alias>,<alias>`: rows of those threads, about 20 per page.
3. `transcript extract claude /path/to/session.jsonl --sections diagnostics`: add `--area main` for the main thread only; `event_refs` gives the first and last ref of each event kind.
4. `transcript dig claude /path/to/session.jsonl <alias>:<pos>-<pos>`: entries; add `--level full` for complete values.
5. `transcript lookup claude /path/to/session.jsonl "<text>"`: find the ref, then dig it.

Examples:

```
# extract: overview, narrowed
transcript extract claude /path/to/session.jsonl --sections stats,facets,warnings

# dig: entries main:5 to main:9, complete values
transcript dig claude /path/to/session.jsonl main:5-9 --level full

# lookup: text, then regex limited to one tool
transcript lookup claude /path/to/session.jsonl "git push" --max-matches 10
transcript lookup claude /path/to/session.jsonl "git (push|pull)" --regex --tool Bash

# lookup: probes (a JSON file or an inline JSON list), one verdict per probe
transcript lookup claude /path/to/session.jsonl --probes /path/to/probes.json
```

A probe is `{id, pattern, regex?, tool?, role?, area?, kind?, min?, max?, before? | after?, order_scope?}`. The verdict is `pass`, `fail` or `not_recorded`.

Size: `extract` aims at 25000 bytes and `dig` at 28000 (`--budget-bytes`). Every output is capped at 28,000 bytes: narrow with `--sections` and `--area`, and use `dig` for detail. When `extract` is over budget it lists each cut with the call that shows it.

MCP: the same inputs as one object, for example `{"subcommand":"dig","agent":"claude","path":"/path/to/session.jsonl","area":"main:5-9","level":"full"}`. CLI flags are kebab-case.

## License

Apache 2.0
