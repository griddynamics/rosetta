#!/bin/bash

set -euo pipefail

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[0;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}=== Rosetta Test Validation ===${NC}"

# Quiet the packages' structured (pino) loggers to warnings+errors only, so runs
# surface real problems without the info-level flood. Both default to 'warn' and
# stay overridable from the caller's environment.
export ROSETTIFY_PLUGINS_LOG_LEVEL="${ROSETTIFY_PLUGINS_LOG_LEVEL:-warn}"
export CURIOCITY_LOG_LEVEL="${CURIOCITY_LOG_LEVEL:-warn}"

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
REPO_ROOT="$( cd "$SCRIPT_DIR/.." && pwd )"
cd "$REPO_ROOT"
test_ts() {  # $1 = path under repo root, $2 = "build" to build first
    local dir="$REPO_ROOT/$1" name; name="$(basename "$1")"
    if [ -d "$dir/node_modules" ]; then
        echo -e "${BLUE}Running $name tests...${NC}"
        [ "${2:-}" = "build" ] && npm --silent --prefix "$dir" run build
        npm --silent --prefix "$dir" run test -- --reporter=minimal
    else
        echo -e "${YELLOW}WARNING: $1/node_modules not found. Skipping $name tests (npm --prefix $1 install).${NC}"
    fi
}

test_ts src/curiocity
test_ts src/hooks
test_ts src/rosettify          build
test_ts src/rosettify-plugins
test_ts src/rosettify-prompts

# Trial tool of the optimize-harness skill (stand-in agents, no model calls).
PYTHON="$REPO_ROOT/venv/bin/python"
if [ -x "$PYTHON" ]; then
    echo -e "${BLUE}Running optimize-harness trial tests...${NC}"
    "$PYTHON" "$REPO_ROOT/.claude/skills/optimize-harness/scripts/test_trial.py"
else
    echo -e "${YELLOW}WARNING: venv/bin/python not found. Skipping optimize-harness trial tests.${NC}"
fi

echo -e "${GREEN}Test validation passed${NC}"
