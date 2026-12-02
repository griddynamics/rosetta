#!/usr/bin/env bash
# Bootstrap a fresh hosted runner for the fixed S-CC-06 workspace.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
env_dir="$HOME/saleor-benchmark/envs/rosetta"
profile="$env_dir/claude"
cli="$env_dir/cli/node_modules/.bin/claude"

if [[ ${1:-} == --check-auth && $# == 1 ]]; then
  : "${CLAUDE_CODE_OAUTH_TOKEN:?Set the SCC06_CLAUDE_OAUTH_TOKEN Actions secret}"
  [[ ${CURIOCITY_CLAUDE_CI_OAUTH:-} == 1 && -z ${ANTHROPIC_API_KEY:-} && -z ${ANTHROPIC_AUTH_TOKEN:-} ]]
  env -u CLAUDE_CONFIG_DIR "$cli" auth status --json | jq -e '.loggedIn == true' >/dev/null
  CLAUDE_CONFIG_DIR="$profile" "$cli" auth status --json | jq -e '.loggedIn == true' >/dev/null
  exit 0
fi
[[ $# == 0 && ${RUNNER_OS:-} == Linux && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
: "${RUNNER_TEMP:?}" "${GITHUB_PATH:?}" "${GITHUB_ENV:?}"
[[ $(node -v) == v24.* ]]
docker info --format '{{.OSType}}' | grep -qx linux
docker compose version
command -v google-chrome
command -v corepack >/dev/null || npm install --global corepack@0.34.5
corepack enable

engine="$root/src/curiocity"
(cd "$engine" && npm ci && npm run build)
echo "CURIOCITY_CLI=$engine/dist/cli.js" >> "$GITHUB_ENV"

# Keep published results and judge state in this attempt's private directory.
results=$(mktemp -d "$RUNNER_TEMP/scc06-results.XXXXXX")
mkdir "$results/judge"
{
  echo "BENCH_JUDGE_JSON_DIR=$results/judge"
  echo "BENCH_COLLECT_RESULTS_OUT=$results/summary.md"
  echo "BENCH_COLLECT_RESULTS_CSV=$results/runs.csv"
} >> "$GITHUB_ENV"

mkdir -p "$profile" "$HOME/saleor-judge" "$HOME/.claude"
npm install --prefix "$env_dir/cli" --no-audit --no-fund @anthropic-ai/claude-code@2.1.305
"$cli" --version | grep -Fx '2.1.305 (Claude Code)'
echo "$env_dir/cli/node_modules/.bin" >> "$GITHUB_PATH"

# Read the exact method settings (including the disabled built-ins).
python3 - "$root/rosetta-benchmarks/saleor/methods/rosetta-flow.md" "$profile" <<'PY'
import json
import re
import sys
from pathlib import Path

method, profile = map(Path, sys.argv[1:])
settings = re.search(r'''cat > "\$CLAUDE_CONFIG_DIR/settings.json" <<'JSON'\n(.*?)\nJSON''', method.read_text(), re.S)[1]
json.loads(settings)
(profile / "settings.json").write_text(settings + "\n")
for config, workspace in [(profile / ".claude.json", Path.home() / "saleor-benchmark"),
                          (Path.home() / ".claude.json", Path.home() / "saleor-judge")]:
    state = json.loads(config.read_text()) if config.exists() else {}
    state["hasCompletedOnboarding"] = True
    state.setdefault("projects", {}).setdefault(str(workspace.resolve()), {})["hasTrustDialogAccepted"] = True
    config.write_text(json.dumps(state) + "\n")
PY

export CLAUDE_CONFIG_DIR="$profile"
"$cli" plugin marketplace add "$root/.scc06-marketplace"
"$cli" plugin install rosetta@rosetta
"$cli" plugin list --json | jq -e '[.[] | select(.id == "rosetta@rosetta" and .enabled and .version == "3.1.17")] | length == 1' >/dev/null
