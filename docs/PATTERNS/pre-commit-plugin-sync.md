# Pre-Commit Plugin Sync Pattern

A pre-commit hook (`scripts/pre_commit.py`) regenerates every plugin under `plugins/` from `instructions/r3/` on every commit, keeping IDE plugin artifacts in sync with source instructions without manual steps. Generation is a single call to `npx -y rosettify-plugins@latest --release r3 --deterministic-hooks false --publish rosetta,rosetta-light`.

## Problem Solved

IDE plugin trees are derived artifacts, not source. Manual sync is error-prone and always forgotten. A pre-commit hook makes the sync automatic and atomic with every commit.

## When to Use

- After modifying any file under `instructions/r3/` (the current release; `instructions/r2/core/` receives backported fixes only).
- The hook runs automatically on `git commit` (requires `git config core.hooksPath .githooks`).
- Run manually: `venv/bin/python scripts/pre_commit.py`.
- Run the generator directly: `npx -y rosettify-plugins@latest [--release r3|r2] [--deterministic-hooks true|false] [--output DIR] [--source DIR]` (default `--release r3`). The generator owns the output folder and removes every subfolder the catalog does not declare, so `DIR` must hold only generated plugins.

## Sync Logic

`scripts/pre_commit.py` runs these checks in order:

1. **hooks build** — compiles TypeScript hooks via `npm --prefix src/hooks run build:quiet`
2. **plugin sync** — runs `npx -y rosettify-plugins@latest --release r3 --deterministic-hooks false` (output to `<repo-root>/plugins`)
3. **verify** — `verify structure`, `verify crossrefs`, `verify hooks content`, `verify counts`, `verify links` (`scripts/verify/`; scope and rules in `docs/definitions/live_counts.json`)
4. **type validation** — runs `src/validate-types.sh` or mypy
5. **tests** — runs the full test suite via `src/run-tests.sh`

`--only <slug>` runs selected steps. The `verify links` step requires `jq` on PATH (`ac_links.sh` exits 2 without it). `plans/issue-315-plugin-sets/verify/ac_equivalence.py` is a manual #315 gate, not part of pre-commit.

## What Gets Generated

One invocation reads `src/rosettify-plugins/plugins.json` and expands sets, variants, and IDE targets, and writes the published plugins (`--publish rosetta,rosetta-light`) as 16 trees under `plugins/`:

- `plugins/rosetta-<ide>` and `plugins/rosetta-<ide>-light` — the `rosetta` set, standard and lightweight
- The `core` set is declared and not published

The eight IDE targets are `claude`, `cursor`, `copilot`, `codex`, `cursor-standalone`, `copilot-standalone`, `antigravity`, `opencode`. `plugins.json` is validated before anything is written, so a malformed catalog aborts the run rather than emitting a partial tree.

## Occurrences

- `scripts/pre_commit.py` — pre-commit orchestration (hooks build → plugin sync → verify steps → type check → tests)
- `.githooks/pre-commit` — hook entry point
- `scripts/verify/` — the verify checks run by the orchestration
- `docs/definitions/live_counts.json` — scope and rules shared by `verify counts` and `verify links`
- `src/rosettify-plugins/plugins.json` — the set catalog the single invocation expands
- `plugins/` — generated output (14 plugin trees)
- `docs/ARCHITECTURE.md` — "Plugins" section
