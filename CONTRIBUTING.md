# Contributing to Rosetta

**Who is this for?** First-time and returning contributors.
**When should I read this?** Before your first PR.

---

## Before You Start

- Read the [OVERVIEW](OVERVIEW.md) to understand what Rosetta is
- Understand the [Architecture](docs/ARCHITECTURE.md)
- Follow the [Developer Guide](DEVELOPER_GUIDE.md)

## What Contributions Are Welcome

- **Documentation** — fixes, clarifications, new guides
- **Prompt artifacts** — new or improved agents, skills, workflows, rules, templates
- **Tooling** — CLI improvements, MCP enhancements, publishing tools
- **Bug fixes** — in any component
- **Website** — content and layout updates in `docs/web/`
- **Feature requests** — open an issue describing the problem and your proposed solution
- **Feedback** — positive or negative, both matter. Tell us what works well, what frustrates you, what confuses you. File an issue or start a discussion. Whenever a run fails, frustrates you, or shows anything you'd like improved, the `post-mortem` skill can root-cause it and draft a sanitized issue for you — it submits only with your explicit approval.

Not sure where your idea fits? Open an issue first.

## How to Contribute

1. Pick a small, scoped issue (or open one with your proposal)
2. Make focused edits. One concern per PR.
3. Validate locally (build, lint, type validation, verify MCP, checks relevant to your change)
4. Submit a PR with rationale and expected behavioral impact

That's it. Small PRs get reviewed faster and merged sooner.

For the full sequence — setup, development, testing, validation, and PR submission — see [Overall Development Flow](DEVELOPER_GUIDE.md#overall-development-flow).

## Inactive Pull Requests

Maintainers mark a pull request with `needs-author-response` only when progress is waiting on its author. Assigned pull requests and pull requests labeled `security`, `pinned`, `help wanted`, or `good first issue` are exempt from the inactivity policy.

After 30 days without activity, the automation warns the author and marks the pull request `stale`. If there is still no activity for 14 more days, it closes the pull request without deleting its branch. Any new comment or pushed commit counts as activity; the next daily run removes the stale label and restarts the timer.

Closing for inactivity is not a judgment on the contribution. The author may reopen the pull request or open a new one rebased on `main` to resume review.

## Prompt Changes

Prompt changes have outsized impact and need extra care. A prompt change modifies how AI agents behave across every project that uses Rosetta.

For the full process — which workflow to run, which model to use, the concrete invocations, what to include in the PR, and the automated review pipelines — see [Developer Guide → Overall Development Flow (step 2)](DEVELOPER_GUIDE.md#overall-development-flow).

Prompt changes require `rosettify-prompts` and `curiocity`, including a comparison of old vs new. [Step 2](DEVELOPER_GUIDE.md#overall-development-flow) says when to use each and gives the commands.

## AI-Assisted Contributions

AI help is welcome. These norms apply:

- **You own the result.** The author is responsible for every line, whether hand-written or generated.
- **No unexplained bulk diffs.** Large generated changes without clear rationale will be sent back.
- **Small PRs.** Prefer reviewable, focused changes over sweeping rewrites.
- **Show the difference.** Prompt, context, and rule changes require before/after behavior examples.
- **No fabrication.** Generated content must not introduce secrets, fake docs, fake benchmarks, or unverifiable claims.

## Pull Request Checklist

The checklist lives in the [pull request template](.github/PULL_REQUEST_TEMPLATE.md). Go through it before requesting review.

GitHub pre-fills the template only for PRs opened in the web UI. If you open a PR from the CLI, run `gh pr create --template .github/PULL_REQUEST_TEMPLATE.md`.

## Community

This project is licensed under [Apache-2.0](LICENSE).

Please treat every interaction with respect. No gatekeeping, no condescension.

## Legal

By contributing to this project, you agree to the [Developer Certificate of Origin (DCO) 1.1](https://developercertificate.org/), certifying that you have the right to submit your contribution under the project’s license; confirm this by adding a `Signed-off-by` trailer to every commit (e.g., `git commit -s`).

---

## Related Docs

- [README](README.md) — what Rosetta is, where to start
- [Developer Guide](DEVELOPER_GUIDE.md) — repo navigation, where to change what
- [Architecture](docs/ARCHITECTURE.md) — system structure, components, data flow
- [Review Standards](REVIEW.md) — what reviewers verify, what authors provide
- [Context](docs/CONTEXT.md) — requirements and decisions
- [Usage Guide](USAGE_GUIDE.md) — how to use Rosetta flows
- [Troubleshooting](TROUBLESHOOTING.md) — symptom-first diagnosis
