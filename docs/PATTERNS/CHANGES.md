# Patterns Change Log

## 2026-11-05 — Customization roots and single `core` folder

Rewrote `domain-set-architecture.md` (now titled Instruction Folder Architecture) for one `core` folder, plugin sets as a catalog capability, and customization roots. Resynced instruction paths in `pre-commit-plugin-sync.md`.

## 2026-07-14 — Release examples resynced to r3

R3 is now the current released version. Release-specific examples across the pattern files were resynced from r2 to r3: instruction source paths (`instructions/r3/core/`), the plugin-generator invocation (`npx -y rosettify-plugins@latest --release r3 --deterministic-hooks false`). Pattern mechanics are unchanged; only the release labels in examples moved.

## 2026-03-27 — Initial extraction (Phase 5, init-workspace-flow upgrade)

Mode: upgrade. All patterns created from scratch (no prior PATTERNS/ folder existed).

### Created (pattern files; only those still present are listed)

| File | Pattern | Source Modules |
|---|---|---|
| `domain-set-architecture.md` (was `layered-instruction-architecture.md`) | Domain Set Architecture | `instructions/` |
| `pre-commit-plugin-sync.md` | Pre-Commit Plugin Sync | `scripts/pre_commit.py`, `plugins/` |

### Skipped

- `docs/web/` (Jekyll site) — static HTML/CSS/config; no recurring code patterns.
- `.github/workflows/` — CI/CD YAML pipelines; patterns are DevOps conventions, not code patterns.
- `test-library/` — integration test scenarios; input files, not code patterns.
