---
name: coding-agents-hooks-authoring
description: "To author, register, and test Rosetta hooks, add a SemanticKind, or debug a hook that won't fire."
tags: [hooks, authoring, registration]
baseSchema: docs/schemas/skill.md
---

<hooks_authoring>

This is for Rosetta's own hook sources. Per-IDE wire contracts, matching and secret pitfalls, testing, safety, proof, and hooks for any other repository: USE SKILL `harness`.

### Hook entry rule

Only files that export `defineHook(…)` AND call `runAsCli(hook, module)` belong directly in `src/hooks/src/hooks/` (exception: the library `read-once-shared.ts`).
Every `.ts` at the top level of that directory becomes a standalone CJS bundle for each IDE in the `build-bundles.mjs` `PLUGINS` array (claude, codex, copilot, cursor, antigravity). Windsurf has an adapter but no bundle.
Helper/data files without `runAsCli` belong in a named subdirectory: `src/hooks/src/hooks/<feature>/`.

### Helper placement

- Feature-local helpers → `src/hooks/src/hooks/<feature>/` (e.g. `src/hooks/src/hooks/dangerous-actions/patterns.ts`).
- Cross-hook runtime helpers → `src/hooks/src/runtime/`.

### Build is non-recursive

`src/hooks/scripts/build-bundles.mjs` uses `readdirSync(hooksDir).filter(f => f.endsWith('.ts'))`.
There is **no `{ recursive: true }`**. Subdirectories are invisible to the bundler.
Adding a top-level `.ts` without `runAsCli` produces a dead bundle for every plugin.
A plugin may opt a hook OUT via `excludeHooks` in the `PLUGINS` array (`build-bundles.mjs`) — e.g. the `antigravity` entry excludes the advise-only hooks, which have no delivery channel there.

### Adding a SemanticKind

When a hook needs a new tool category (e.g. `mcp-call`):

1. **`src/hooks/src/runtime/ide-registry.ts`** — add a row to `TOOL_KINDS` with all 6 IDE columns (`null` where the IDE has no such tool). `SemanticKind = keyof typeof TOOL_KINDS`; TypeScript types every column.
2. **`src/hooks/src/runtime/ide-rows/<ide>.ts`** — add the tool names to each IDE's own `TOOL_KINDS`: adapters look up these, not the registry, and TypeScript does not enforce them. Special logic (e.g. prefix-match for `mcp__.*`) → a conditional branch at the top of `lookupToolKind`, before the table loop.
3. **Hook entry** — add the new kind to `def.on.toolKinds`.
4. **Matcher in `hooks.json.tmpl`** — widen to include new tool names/patterns.

Order matters: `executeHook` in `run-hook.ts` gates on `toolKinds` before calling `def.run(ctx)`. Matcher passes the event in; `toolKinds` must include the mapped kind or the call is dropped silently.

### Registration

Every new hook must appear in each registering plugin's `hooks.json`, inside the `{{#if deterministic_hooks}}` guard. The canonical sources are the `hooks.json.tmpl` templates; direct edits to generated `hooks.json` files are overwritten on the next `npx rosettify-plugins` run.

Template paths by plugin, all under `src/rosettify-plugins/plugins/` (templates are generator input only — `.tmpl` files are not emitted into the generated `plugins/` tree):
- `template-claude/hooks/hooks.json.tmpl`
- `template-codex/.codex-plugin/hooks.json.tmpl`
- `template-copilot/hooks/hooks.json.tmpl` (+ `template-copilot/.github/plugin/hooks.json.tmpl`)
- `template-cursor/hooks.json.tmpl` (+ `template-cursor/hooks/hooks.json.tmpl`)
- `template-antigravity/hooks.json.tmpl`
- Windsurf has no `build-bundles.mjs` `PLUGINS` entry, no `template-windsurf` folder and no `hooks.json` registration.

The generator ships a bundle only when both lists name it:
- `hooks` of each hook-carrying set in `src/rosettify-plugins/plugins.json` (support modules → `hookSupportModules`).
- `TARGET_HOOK_MODULES` in `src/rosettify-plugins/src/spec/targets.ts`. This is a generator change: build and run the local generator, because the sync command uses the published one.

### Leaving a hook out of one IDE

`excludeHooks` stops the bundle being built. A bundle that is built but not registered must be listed in `hooks-registered.test.ts`: `NEVER_REGISTERED` (libraries) or `UNREGISTERED_BY_IDE`.

### Tests

Co-locate tests in `src/hooks/tests/<hook-name>.test.ts`. `src/hooks/tests/regression/hooks-registered.test.ts` checks generated plugin folders: every shipped bundle is referenced in `hooks.json` and every reference has a bundle. Shipped plugins are built with `--deterministic-hooks false` (no bundles), so a missing registration shows only on a tree built with `true` (`ROSETTA_PLUGINS_DIR` points the test at it). Also update the hook lists in `bundle-isolation.test.ts` and `read-once-template-registration.test.ts`.

### Sync command

After any source change under `src/hooks/src/` or the instruction sources:

```bash
venv/bin/python scripts/pre_commit.py
```

This builds CJS bundles, runs full test suite, and runs `npx rosettify-plugins` to sync the instructions → published plugin directories.

### Pitfalls

- **Helper files in top-level** — produces dead bundles for every plugin + false regression test failures. Fix: move to subdirectory.
- **Missing registration** — hook fires silently nowhere.
- Updating instructions/* and plugins/* which serve completely different purpose.

### Reference files

```
src/hooks/scripts/build-bundles.mjs
src/hooks/src/runtime/ide-registry.ts
src/hooks/src/runtime/ide-rows/claude-code.ts
src/hooks/src/runtime/run-hook.ts
src/rosettify-plugins/plugins.json
src/rosettify-plugins/src/spec/targets.ts
src/rosettify-plugins/plugins/template-claude/hooks/hooks.json.tmpl
src/hooks/tests/regression/hooks-registered.test.ts
```

</hooks_authoring>
