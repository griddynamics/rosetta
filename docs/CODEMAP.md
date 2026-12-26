Code map of the Rosetta workspace — modules, key files, and entry points, 3-4 levels deep.

## / — repo root (7,054 tracked files; 2,020 excluding the generated `plugins/` tree)

README.md OVERVIEW.md QUICKSTART.md USAGE_GUIDE.md DEVELOPER_GUIDE.md CONTRIBUTING.md
INSTALLATION.md PLUGINS.md CONFIGURATION.md FAQ.md TROUBLESHOOTING.md REVIEW.md SECURITY.md
CHANGELOG.md AGENTS.md NOTICE LICENSE
requirements.txt src/validate-types.sh
.gitignore .claude-plugin .cursor-plugin .cursorignore

## src/hooks/ — IDE hook runtime (TypeScript, esbuild per-IDE bundles)

src/adapter.ts src/adapters/ src/entrypoints/ src/hooks/ src/runtime/ scripts/build-bundles.mjs tests/

## src/rosettify-plugins/ — plugin generator (rosettify-plugins on npm)

src/cli.ts src/generate.ts src/spec/ src/plugin-processors/ plugins/ (generator templates) profiles/ tests/

## src/rosettify/ — local plan/specs CLI + MCP (rosettify on npm)

src/bin/rosettify.ts src/frontends/ src/registry/ src/commands/plan/ src/commands/specs/ src/shared/ tests/

## src/rosettify-prompts/ — prompt A/B/N bench against the Anthropic API (dev tool)

src/ tests/ evals.json

## src/curiocity/ — eval harness driving agent CLIs over a PTY (curiocity on npm)

src/orchestrator/ src/curion/ src/agents/ src/evaluators/ src/reporters/ docs/architecture.md

## instructions/ — prompt library

One folder, `core`, lives under `instructions/r3/`. `src/rosettify-plugins/plugins.json` declares which folders each plugin set bundles.

### instructions/r3/core/ — skills, agents, workflows, rules, bootstrap (current release)

#### instructions/r3/core/skills/ — 44 skill folders

backlog/ checklist/ codemap/ coding/ coding-agents-farm/ coding-agents-hooks-authoring/
coding-agents-prompt-authoring/ dangerous-actions/ data-collection/ debugging/ design/
deviation/ discovery/ harness/ hitl/ large-workspace-handling/ load-project-context/
natural-writing/ orchestration/ planning/ post-mortem/ qa-knowledge/ qa-structure/
questioning/ reasoning/ requirements-authoring/ requirements-use/ research/
reverse-engineering/ risk-assessment/ rosetta/ security/ self-learning/ self-organization/
sensitive-data/ solr-extending/ solr-query/ solr-schema/ solr-semantic-search/
specflow-use/ subagent-directives/ tech-specs/ testing/ tutorial/

The eight per-IDE configure guides live inside one of these:
`skills/harness/references/configure/` (antigravity.md claude-code.md codex.md cursor.md
github-copilot.md jetbrains-junie.md opencode.md windsurf.md). There is no plugin-root
`configure/` folder.

#### instructions/r3/core/agents/ — 11 agents (22 files)

architect.md discoverer.md engineer.md executor.md implementer.md planner.md
prompt-engineer.md requirements-engineer.md researcher.md reviewer.md validator.md
(each has a `~profile-lightweight-only~overwrite~.md` twin, hence 22 files)

#### instructions/r3/core/workflows/ — 69 files (70 with the light twin), 17 entry-point flows

adhoc-flow.md api-aqa-flow.md aqa-flow.md arrange-workspace-flow.md code-analysis-flow.md
coding-agents-prompting-flow.md coding-flow.md coding-light-flow.md external-lib-flow.md
help-flow.md init-workspace-flow.md modernization-flow.md requirements-authoring-flow.md
research-flow.md security-flow.md testgen-flow.md ui-aqa-flow.md
(`<flow>-*` phase files; `coding-flow-phases.md` has a `~profile-lightweight-only~overwrite~` twin)

`aqa-flow.md` is a backward-compat router over `ui-aqa-flow`, `api-aqa-flow`, and
`testgen-flow`.

#### instructions/r3/core/rules/ — 4 rule files

bootstrap-alwayson.md
local-files-mode.md plugin-files-mode.md speckit-integration-policy.md

In r3 `core`: 44 skills, 69 workflow files, 4 rules, 11 agents (22 files).
17 of the workflow files are entry points (frontmatter `tags: ["workflow"]`); 15 of those
are distinct request types, since `aqa-flow` is a backward-compat router over
`ui-aqa-flow`/`api-aqa-flow`/`testgen-flow` and `coding-light-flow` is a variant of
`coding-flow`.

## plugins/ — IDE plugin definitions (auto-generated, never hand-edited)

One `npx -y rosettify-plugins@latest` call reads `src/rosettify-plugins/plugins.json` and
writes the published folders here. Folders are named `rosetta-<ide>` and `rosetta-<ide>-light`:
eight IDE targets, two variants, 16 folders. The `core` set is declared and not published
(`--publish rosetta,rosetta-light`).

### plugins/rosetta-<ide>/ — the full plugin

agents/ hooks/ rules/ skills/ workflows/ (folder names vary per IDE; Cursor uses
`commands/`, Copilot `prompts/`, Codex, Antigravity and OpenCode restructure workflows into skills)

### plugins/rosetta-<ide>-light/ — same content, lightweight profile

No plugin contains an `INDEX.md`.

## docs/ — project documentation and website

### docs/web/ — Jekyll static site (GitHub Pages)

_config.yml index.md overview.md roadmap.md contribute.md search.json Gemfile

#### docs/web/_includes/

nav.html try-rosetta.html

#### docs/web/_layouts/

default.html docs.html

#### docs/web/assets/

styles.css brand/

### docs/ — architecture and reference docs

CONTEXT.md ARCHITECTURE.md AUTOMATION-ARCHITECTURE.md TODO.md
TECHSTACK.md CODEMAP.md DEPENDENCIES.md ASSUMPTIONS.md MODERNIZATION.md hooks-verify.md
definitions/ hooks/ images/ PATTERNS/ requirements/ schemas/

## agents/ — workspace agent state files

IMPLEMENTATION.md MEMORY.md init-workspace-flow-state.md TEMP/

## scripts/ — developer tooling

pre_commit.py bump_versions.sh sync_user_guide_web.py sync_guides_web.py

## test-library/ — integration test scenarios

aqa/ code-analysis/ coding/ help/ hooks/ init/ modernization/ planning/
prompting/ questions/ reasoning/ research/ techspecs/ test-cases/ testgen/

## .github/workflows/ — CI/CD pipelines (21 files)

ci-curiocity.yml ci-github-scripts.yml ci-rosetta-hooks.yml
ci-rosettify.yml ci-rosettify-plugins.yml ci-rosettify-prompts.yml
publish-curiocity.yml publish-instructions.yml publish-rosettify.yml
publish-rosettify-plugins.yml publish-rosettify-prompts.yml
pages.yml codeql.yml e2e-testing.yml stale.yml validate-prompts.yml validate-test-cases.yml
repo-analysis.yml repo-implement.yml repo-plan.yml repo-triage.yml
