#!/bin/bash

set -euo pipefail

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[0;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}=== Rosetta Type Validation ===${NC}"

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
REPO_ROOT="$( cd "$SCRIPT_DIR/.." && pwd )"
cd "$REPO_ROOT"
typecheck_ts() {  # $1 = path under repo root, $2 = npm script
    local dir="$REPO_ROOT/$1" name; name="$(basename "$1")"
    if [ -d "$dir/node_modules" ]; then
        echo -e "${BLUE}Typechecking $name...${NC}"
        npm --silent --prefix "$dir" run "$2"
    else
        echo -e "${YELLOW}WARNING: $1/node_modules not found. Skipping $name typecheck (npm --prefix $1 install).${NC}"
    fi
}

typecheck_ts src/curiocity          lint
typecheck_ts src/hooks              check
typecheck_ts src/rosettify          typecheck
typecheck_ts src/rosettify-plugins  typecheck
typecheck_ts src/rosettify-prompts  typecheck

echo -e "${GREEN}Type validation passed${NC}"
