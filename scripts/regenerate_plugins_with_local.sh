#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

npm --prefix src/hooks run build:quiet --silent
npm --prefix src/rosettify-plugins run build
node src/rosettify-plugins/dist/cli.js --source . --release r3 --deterministic-hooks false --publish rosetta,rosetta-light "$@"
