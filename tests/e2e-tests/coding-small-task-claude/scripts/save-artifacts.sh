#!/usr/bin/env bash
# Copy the run's artifacts into $RUN. Taken from rosetta-benchmarks/saleor/methods/rosetta-flow.md,
# step 10, with two changes: T1 comes from $BENCH_T1, and $BENCH_TRANSCRIPT, when set, names the
# agent's transcript because Claude's project-directory encoding can differ from the method's example.
# Needs in the environment: RUN, BENCH_DIR, CLAUDE_CONFIG_DIR, SB, BENCH_T1.
# Optional: BENCH_REQUIRE_SESSION_ID=1, BENCH_TRANSCRIPT.
T1="${BENCH_T1:?BENCH_T1 is required}"   # the time of the first "done", from the report
failed=0
cp -R "$BENCH_DIR/run-output/." "$RUN/" || failed=1
source_logs="$CLAUDE_CONFIG_DIR/projects/$(echo "$BENCH_DIR" | tr / -)"
if [ -f "$RUN/agent-session-id" ] || [ "${BENCH_REQUIRE_SESSION_ID:-0}" = 1 ]; then
  session_id=$(cat "$RUN/agent-session-id" 2>/dev/null)
  case "$session_id" in ''|*[!A-Za-z0-9_-]*) source_logs="" ;; *) source_logs="${BENCH_TRANSCRIPT:-$source_logs/$session_id.jsonl}" ;; esac
fi
if [ -n "$source_logs" ]; then
  python3 "$SB/scripts/session-usage.py" "$source_logs" --t1 "$T1" --copy-to "$RUN" --out "$RUN/tokens.md" || failed=1
else
  failed=1
fi
mkdir -p "$RUN/workspace-root" || failed=1
shopt -s dotglob nullglob
for f in "$BENCH_DIR"/*; do
  case "${f##*/}" in saleor | saleor-dashboard | react-storefront | seed.dump | logs | envs | run-output | .claude | .specify | .aidlc | .github | .gitignore) continue ;; esac
  cp -R "$f" "$RUN/workspace-root/" || failed=1
done
exit "$failed"
