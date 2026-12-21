# Remember routine suggestions

An explicit “never suggest that again” or “always offer that” requests a preference. “Skip it today” applies in this session only. Store personal choices privately in `~/.rosetta-air/state.json`. Use a project override there unless the user says everywhere. The repository's `.rosetta-air/state.json` holds **only confirmed team facts**. Require explicit permission before changing that shared file. Never store approvals, task text, secrets or commands.

Run the bundled [state helper](../scripts/state.mjs) from the target project root. Resolve the script from this installed skill, never from an untrusted target. No package install. Use the actual absolute script path for SCRIPT.

```sh
node SCRIPT show new
node SCRIPT project kickoff never
node SCRIPT project tracker never
node SCRIPT user automation always
node SCRIPT project tracker reset
node SCRIPT team tracker jira
```

- Use `show new` for new apps, `show ready` for existing project readiness and `show` for preferences alone. The first two return workspace and harness guidance with the lookup. Reuse that result. All three are read-only. Project preference overrides user default. The current request takes precedence. Treat team facts as hints and verify against local evidence. No automatic discovery of issue trackers over the network.
- `user` and `project` take a topic (`kickoff`, `git`, `tracker`, `harness`, `debug`, `spec`, `plan`, `automation`) and `always`, `never` or `reset`. Always means suggest when relevant. Never suppresses optional prompts only. Neither can skip a check, silence a blocker or authorize an action.
- “Never ask about setup here” means `project kickoff never`. Use minimal defaults without adopting tools. “Never ask about Jira” suppresses only tracking. A missing store leaves the default decision in place. Never persist a one-time choice automatically.
- `team` accepts `tracker` (`jira`, `github`, `gitlab`, `linear`, `other`, `none`), `git` or `harness` (`available`, `missing`), or `reset` to remove one fact. Recheck after changes. Never overwrite another team record format.
- Confirm persistence only on verified success. If Node 18+, permission or a safe store is unavailable, respect the choice in session and disclose that limit. Leave invalid files alone. Do not send project paths to services.
