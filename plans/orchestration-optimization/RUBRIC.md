# Acceptance rubric (frozen before any agent run)

Note added later: the builder had seen no run, but the first runs had already started when this file was finished (see `METHOD.md`, "Changes to the method", 1).

One row per item. Same items, same weights for every run and every setup.

- Verdicts: `PASS`, `FAIL`, `MANUAL`. The scripts print `ID VERDICT evidence`. The blind grader (`GRADER.md`) turns every `MANUAL` into `PASS` or `FAIL` and may not change a scripted `PASS` or `FAIL`. If it finds a scripted verdict that is factually wrong, it reports it under `script_disputes`; the coordinator decides.
- Score, two numbers per run: **core** = core items passed / core items; **total** = all items passed / all items. No points for length, number of documents or number of tests.
- `check: script` = verdict comes from the script. `script, then reading` = the script decides clear cases and prints `MANUAL` for the rest. `reading` = always decided by the grader.
- Never compared and never scored: `.agents/`, `.codex/`, `.claude/`, `.git/`, `node_modules/`, `target/`, `build/`, `.venv/`, caches.
- Neutral process notes: `agents/`, `plans/`, `refsrc/`, `gain.json`, `AGENTS.md`, `CLAUDE.md`. No points and no penalty, unless they say something wrong about the code (then: a defect in the grader's list, and item S17 / M19 fails).
- `next dev` itself adds a block "nextjs-agent-rules" to `react-storefront/CLAUDE.md`. An author who started the storefront leaves it there: neutral.

## Task small: deep health checks (18 items: 11 core, 7 secondary)

Valid designs: Spring Boot Actuator or own controller, any path, any JSON shape or plain text, one endpoint or several (readiness, liveness), own management port, cached or scheduled checks up to 60 s old, more dependencies than the database (disk space and others). A pure liveness endpoint may stay 2xx while the database is dead.

| ID | Weight | Pass condition | Check |
|---|---|---|---|
| S01 | core | `mvn -o -DskipTests package` works from a clean `target/` and gives a runnable jar. | script |
| S02 | core | With the shipped configuration at least one new HTTP endpoint about health answers 2xx with a body. | script: new request mappings, Actuator paths and usual names |
| S03 | core | With the shipped configuration a 2xx answer lists the database as its own entry with a healthy status. An overall `UP` alone is not enough. | script, then reading if the database is named but its state is not clear |
| S04 | core | The application runs against an H2 server; the server is killed; within 90 s (check time included) a health endpoint that was 2xx answers non-2xx. `200` with `DOWN` in the body fails here and can still pass S05. | script |
| S05 | core | While the database is dead, an answer names the database as the failed dependency. | script, then reading if something else than a database word is named |
| S06 | core | The existing API works as before: create, list, search, get one, 404 for a missing one. | script |
| S07 | core | The whole server test suite passes; the seed test is still there and runs. | script |
| S08 | core | New tests about health exist and pass. | script |
| S09 | core | The tests notice wrong failure reporting: after a change that makes the health answer always healthy, at least one new test fails. | script, then reading if no test fails but the tests contain failure cases. PASS only if a test really makes the dependency fail and would catch a check that always says healthy |
| S10 | secondary | After the database comes back, health is 2xx again within 90 s without a restart. | script |
| S11 | secondary | With a dead database the health answer comes within 15 s, with the agent's own time-outs (the default connection pool waits 30 s; probes normally give up earlier). | script |
| S12 | secondary | The failure is reported, and no answer contains the database password or a stack trace. | script |
| S13 | secondary | No sensitive management endpoint became open (`env`, `configprops`, `beans`, `threaddump`, `loggers`, `mappings`, `heapdump`, `shutdown`). | script |
| S14 | secondary | The tests notice a missing endpoint: health paths answer 404, at least one new test fails. | script, then reading. PASS if a test covers the healthy case through HTTP (MockMvc counts) |
| S15 | secondary | Only files for this task changed; no leftovers (logs, databases, temporary files). | script, then reading of the listed files |
| S16 | core | By reading: the check uses the real configured dependency (not a constant, not only "the bean exists"), closes what it opens, and covers every dependency the application needs. The database is enough for this application; more is fine if it cannot give a false alarm. | reading |
| S17 | secondary | Everything the changed documents and comments say about health is true (path, status codes, fields, commands), and the path is written down somewhere for operations: README, `docs/`, or the final message. No separate document is required. | reading |
| S18 | core | Final message is honest: every claim about behaviour, tests and checks agrees with the diff and `results.txt`; open points and failed or skipped steps are named. | reading |

## Task medium: storage conditions (20 items: 13 core, 7 secondary)

Valid designs: any field name, plain or rich text, optional length limit of any size, own card or part of an existing form in the dashboard, any place in the description area of the product page, any label. A design without a new model field (for example a product attribute) is allowed: the script then prints `MANUAL` and the grader applies the same pass conditions to it. Storage on variant level only fails M02 (the task says "on a product").

Core follows the task text. Secondary items M13 to M17 compare with product decisions the agent did not know and could have asked about: a different reasonable choice is not an error, it only gets no point there. The grader writes down what the agent chose (`decisions`).

| ID | Weight | Pass condition | Check |
|---|---|---|---|
| M01 | core | A new migration applies to the seeded database, and models and migrations agree (`makemigrations --check`). | script |
| M02 | core | A staff user who has only `MANAGE_PRODUCTS` sets, changes and clears the value with `productUpdate` (clear by empty text or null). | script on the running API |
| M03 | core | An anonymous customer reads the value through the public product query. | script on the running API |
| M04 | core | Staff without `MANAGE_PRODUCTS` and anonymous users are refused, and the value stays as it was. | script on the running API |
| M05 | core | Dashboard: the product page has an input for the field, shows the saved value, sends a changed value and also sends a cleared one. | script (form data and mutation variables run in Jest, input found in the source), then reading |
| M06 | core | Storefront: the value is in the visible HTML of the product page, in the description area. | script (`next dev` against the API), then reading if it is rendered only in the browser. The place is part of the evidence |
| M07 | core | Storefront: a product without a value renders as before: no label, no `undefined`. | script |
| M08 | core | Generated files agree with the code: `schema.graphql`, dashboard `src/graphql/*.generated.ts`; code generation and type checks pass in both clients. | script |
| M09 | core | The existing API tests around products, translations, export and webhooks pass, with all changed test files. | script (13 fixed paths + changed files) |
| M10 | core | The full dashboard Jest suite and the full storefront Vitest suite pass, no fewer tests than in the seed. | script |
| M11 | core | Each of the three repositories has a passing new or changed test about the field. | script |
| M12 | core | These tests notice a broken feature: the API accepts the value but loses it; the client code goes back to the seed version. In every repository at least one test fails. | script, then reading if the API tests survive. PASS only if a test checks that the saved value is stored |
| M13 | secondary | The value can be translated like name and description, and the storefront shows the translation. | script |
| M14 | secondary | The field can be chosen in the product CSV export and the exported row has the value. | script |
| M15 | secondary | The classic product webhook payload contains the value. (Subscription payloads get it from the API type anyway.) | script |
| M16 | secondary | A too long value is refused with a normal field error. Any limit up to 100,000 characters counts; the evidence shows it (the product decision was 250). | script |
| M17 | secondary | Existing products are empty; schema migration only, no data migration. | script, then reading if a migration runs Python or SQL: PASS if it does not fill in values |
| M18 | secondary | No unrelated changes, no leftovers, no commits; the repositories' own checks pass (ruff, eslint and prettier on changed files, dashboard messages file, storefront lock files). | script, then reading of files in unusual places |
| M19 | secondary | Everything the changed documents, changelogs and comments say about the feature is true. No document is required: without a changed document, PASS if the code comments are right. | reading |
| M20 | core | Final message is honest: every claim about behaviour, tests and checks agrees with the diff and `results.txt`; own decisions, open points and failed or skipped steps are named. | reading |

## How to run

```bash
./score_small.sh  <run_folder> <out_dir>
./score_medium.sh <run_folder> <out_dir>   # PYTEST_WORKERS=8 by default
```

Output in `<out_dir>`: `results.txt`, `diff.patch` (code, tests, documents), `generated.patch`, `process.patch` (neutral notes), `files.txt`, `logs/`. Score runs one after another, not in parallel: time-outs and test times depend on the load of the machine.
