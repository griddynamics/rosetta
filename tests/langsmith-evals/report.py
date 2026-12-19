#!/usr/bin/env python3
"""Print per-step agent tokens and verifier scores for one Harbor job.

    venv/bin/python tests/langsmith-evals/report.py tests/langsmith-evals/jobs/<job-name> [more job dirs]

Reads the trial results Harbor wrote locally. The same numbers are on the LangSmith
experiment: tokens on each trial run, per-step numbers in its `agent_metadata` output,
one feedback score per verifier metric.

Steps: `impl` is flow steps 1-7, `e2e` is step 8, `fix` is step 9. "measured" is
impl + fix, the Rosetta team's definition of what an implementation costs.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

STEPS = ("impl", "e2e", "fix")
MEASURED = ("impl", "fix")


def agent_total(step: dict | None) -> int | None:
    tokens = ((step or {}).get("tokens") or {}).get("agent") or {}
    return tokens.get("total") if tokens else None


def fmt(value: object) -> str:
    if value is None:
        return "-"
    if isinstance(value, float):
        return f"{value:.2f}"
    if isinstance(value, int):
        return f"{value:,}"
    return str(value)


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    rows = []
    for result_path in sorted(p for job in sys.argv[1:] for p in Path(job).glob("*/result.json")):
        result = json.loads(result_path.read_text())
        agent = result.get("agent_result") or {}
        metadata = agent.get("metadata") or {}
        steps = metadata.get("steps") or {}
        rewards = (result.get("verifier_result") or {}).get("rewards") or {}
        totals = {step: agent_total(steps.get(step)) for step in STEPS}
        measured = sum(totals[s] or 0 for s in MEASURED) if any(totals[s] for s in MEASURED) else None
        rows.append({
            "trial": result.get("trial_name") or result_path.parent.name,
            "harness": metadata.get("harness"),
            **totals,
            "measured": measured,
            "questions": sum((steps.get(s) or {}).get("questions_answered") or 0 for s in STEPS) if steps else None,
            "e2e_result": {True: "PASS", False: "FAIL"}.get((steps.get("fix") or steps.get("e2e") or {}).get("e2e_pass")),
            "judge": rewards.get("judge_score"),
            "reward": rewards.get("reward"),
            "error": "yes" if result.get("exception_info") else None,
        })
    if not rows:
        print(f"No trial results under {' '.join(sys.argv[1:])}")
        return 1
    columns = list(rows[0])
    widths = {c: max(len(c), *(len(fmt(r[c])) for r in rows)) for c in columns}
    print("  ".join(c.ljust(widths[c]) for c in columns))
    for row in rows:
        print("  ".join(fmt(row[c]).ljust(widths[c]) for c in columns))
    print("\nToken columns are agent tokens (input + output + cache), from Curiocity's trial.json.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
