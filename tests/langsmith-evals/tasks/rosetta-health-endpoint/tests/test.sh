#!/usr/bin/env bash
# Harbor verifier entry point. Runs after the agent, in the same sandbox, as its own
# process: nothing here shares a session with the agent under test.
set -uo pipefail
mkdir -p /logs/verifier
python3 -u /tests/verify.py 2>&1 | tee /logs/verifier/verify.log
