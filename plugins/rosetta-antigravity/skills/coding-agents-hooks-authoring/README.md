# coding-agents-hooks-authoring
Reference sheet for authoring, registering, and debugging Rosetta's cross-IDE hooks and their SemanticKind taxonomy.

Author, register, and debug hooks that fire on agent actions across every supported IDE.

## Why it exists
Without this skill a capable model would place a new hook helper file directly at the top level of `src/hooks/src/hooks/`, assume the bundler recurses into subdirectories, forget to add the hook to every plugin's `hooks.json.tmpl`, or widen a JSON matcher without also updating `lookupToolKind`/`toolKinds` — each of these produces a hook that silently never fires (or produces a dead bundle) with no error at authoring time, only a runtime no-op, or a regression-test failure where the test can see it.

## When to engage
Triggers: authoring or registering a Rosetta hook, adding a `SemanticKind`, or debugging a hook that won't fire (per `description`). Not restricted to orchestrator or subagents — it both auto-engages on matching context and is directly callable by any agent. No declared `<prerequisites>` (schema section absent here).

## How it works
Single flat `SKILL.md`; no `assets/` or `references/` subfolders — everything lives under one root `<hooks_authoring>` wrapper (a non-standard tag name; the skill does not use the schema's usual `<role>`/`<when_to_use_skill>`/`<core_concepts>`/`<process>` section split). Body opens with the scope line that routes per-IDE contracts and other repositories' hooks to `harness`, then plain `###` subsections: hook entry rule, helper placement, non-recursive build, adding a SemanticKind (4-step procedure), registration paths per plugin, leaving a hook out of one IDE, tests, sync command, pitfalls, and a reference-files list.

## Mental hooks & unexpected rules
- "There is **no `{ recursive: true }`**. Subdirectories are invisible to the bundler." — a helper file dropped one level too shallow silently compiles into a dead top-level bundle for all 5 IDEs.
- "adapters look up these, not the registry, and TypeScript does not enforce them" — a kind added only to `ide-registry.ts` type-checks and never fires.
- "Matcher passes the event in; `toolKinds` must include the mapped kind or the call is dropped silently." — widening `hooks.json.tmpl`'s matcher alone does nothing; the drop has no log line.
- "Direct edits to generated `hooks.json` files are overwritten on the next `npx rosettify-plugins` run." — the template (`.tmpl`) is the only editable source; the generated file is a build artifact.
- "The generator ships a bundle only when both lists name it" — a template registration alone ships nothing.
- "a missing registration shows only on a tree built with `true`" — the shipped posture cannot catch it.

## Invariants — do not change
- `name: coding-agents-hooks-authoring` must equal the folder name; registered in `docs/definitions/skills.md` (line 43) — renaming either breaks discovery.
- Root `<hooks_authoring>` open/close tag pair — the schema convention is `<[the_skill_name]>` (matching the skill name), but this skill uses a distinct wrapper name; keep it internally consistent since nothing external parses it, but do not assume it equals the skill name when copying the schema template.
- Exact file paths and symbol names quoted in the body (no line numbers: they go stale) are load-bearing pointers into the real source tree; if the referenced code moves, these become silently stale documentation.
- The 5 `template-<ide>` `hooks.json.tmpl` paths listed under Registration are the canonical source list. The Windsurf line (adapter only: no `PLUGINS` entry, no template, no registration) prevents the assumption that Windsurf ships hooks — keep it until Windsurf becomes a generator target.
- Sync command `venv/bin/python scripts/pre_commit.py` is the only documented way to rebuild bundles, run tests, and re-sync the core instructions into plugin directories; changing this command without updating the underlying script breaks every downstream plugin.
- Frontmatter `description` is the always-visible, keyword-dense trigger for auto-activation ("author, register, and test Rosetta hooks, add a SemanticKind, or debug a hook that won't fire") — thinning these keywords narrows when the model self-selects this skill.
- Hook event names (`PreToolUse` and siblings), the `hooks.json`/`hooks.json.tmpl` schema shape, and the `SemanticKind`/`TOOL_KINDS` naming are external IDE contracts shared with `src/hooks/src/runtime/ide-registry.ts` and 5 plugin templates; renaming any of these in prose without renaming them in source produces documentation that no longer matches the code it describes.

## Editing guide
Safe to change: prose wording inside each `###` subsection, reordering pitfalls, adding new pitfalls. Handle with care: the 4-step SemanticKind procedure (order matters — `toolKinds` gating happens in `executeHook` before `run(ctx)`), and every quoted path and symbol (verify against source before editing, since staleness is silent). New content belongs directly in `SKILL.md`; there is no `assets/`/`references/` split — if per-IDE detail grows, that split (one file per IDE row, or a dedicated `references/semantic-kinds.md`) is the natural place to move it. No other skill or rule file in the plugin root (`.`) references this skill by name (confirmed by repo-wide grep) — it is a standalone reference sheet, not a declared prerequisite of anything else. It points to `harness` for what is not Rosetta-specific; do not copy that content here.
