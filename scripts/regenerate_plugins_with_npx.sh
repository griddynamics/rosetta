#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

npm --prefix src/hooks run build:quiet --silent
npx -y rosettify-plugins@latest --source . --release r3 --deterministic-hooks false --publish rosetta,rosetta-light "$@"
