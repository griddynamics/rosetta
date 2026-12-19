#!/usr/bin/env bash
# Runs once inside a LangSmith sandbox booted from system/default. The result is
# captured as the eval toolchain snapshot. No credentials are used or stored here.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

: "${CLAUDE_CODE_VERSION:?}" "${CODEX_VERSION:?}"

apt-get update -qq
apt-get install -y -qq openjdk-17-jdk-headless zip unzip >/dev/null

# Agent CLIs under test, pinned.
npm install -g --silent "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" "@openai/codex@${CODEX_VERSION}"

# Curiocity, built from the source tree that build_snapshot.py uploaded.
mkdir -p /opt/curiocity
tar -xzf /tmp/curiocity-src.tgz -C /opt/curiocity
cd /opt/curiocity
npm ci --silent
npm run build --silent
printf '#!/usr/bin/env bash\nexec node /opt/curiocity/dist/cli.js "$@"\n' > /usr/local/bin/curiocity
chmod +x /usr/local/bin/curiocity

# LangSmith tracing plugin for Claude Code: loaded per session with --plugin-dir.
git clone --quiet --depth 1 https://github.com/langchain-ai/langsmith-claude-code-plugins /opt/langsmith-claude-code-plugins

# LangSmith tracing plugin for Codex: installed into a seed home that Curiocity
# copies into each trial's isolated CODEX_HOME (profile field `codexHomeSeed`).
export CODEX_HOME=/opt/codex-seed
mkdir -p "$CODEX_HOME"
codex plugin marketplace add langchain-ai/langsmith-codex-plugins
codex plugin add tracing@langsmith-codex-plugins

rm -f /tmp/curiocity-src.tgz
echo "java: $(java -version 2>&1 | head -1)"
echo "claude: $(claude --version)"
echo "codex: $(codex --version)"
echo "curiocity: $(node -p "require('/opt/curiocity/package.json').version")"
echo "user: $(id -un) home: $HOME"
