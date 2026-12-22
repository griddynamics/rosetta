#!/usr/bin/env python3
"""Verify the hosted S-CC-06 attempt and stage its evidence for upload.

The run folder is the `BENCH_RUN_DIR` the trial wrote to. Curiocity output, the judge score and
the published summary and CSV all live under its `session/` folder."""
import argparse
import csv
import hashlib
import json
import os
import re
import runpy
import sys
from pathlib import Path
from uuid import UUID

SALEOR = Path(__file__).resolve().parents[2]
FOLDER = "small-storage-conditions/claude-code/rosetta-flow"
CASE = "coding-small-task-claude"
METRICS = ("save_complete", "report_ok", "after_run_ok", "judge_ran", "finalize_ok", "collect_results_ok",
           "judge_published", "evaluation_complete")
SCORES = ("total", "bonus", "blockers", "majors", "minors", "strengths")
CREDENTIAL = re.compile(rb"sk-ant-[\w-]{12,}|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{20,}")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def one(paths, description):
    matches = list(paths)
    require(len(matches) == 1, f"Expected exactly one {description}, found {len(matches)}")
    return matches[0]


def safe_file(path):
    require(path.absolute() == path.resolve() and path.is_file(), f"Missing or linked evidence file: {path.name}")
    return path


def read_json(path):
    return json.loads(safe_file(path).read_bytes())


def require_finished(trial, name):
    """A finished Curiocity trial has passed and its last completion checkpoint is `finish`."""
    checkpoints = trial.get("checkpoints") or []
    require(trial["status"] == "passed" and checkpoints and checkpoints[-1]["action"] == "finish",
            f"{name} incomplete (trial status: {trial['status']})")


def stage(source, destination):
    data = safe_file(source).read_bytes()
    require(not CREDENTIAL.search(data), "Credential-shaped content detected in evidence")
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)


def verify(engine, artifact, run):
    csv_path = run / "session/runs.csv"
    summary_path = run / "session/summary.md"
    trial_path = one(engine.glob("run-*/trials/*/*/*/trial.json"), "outer trial")
    require(trial_path.parts[-5:] == ("trials", CASE, "claude-code", "1", "trial.json"), "Unexpected trial path")
    trial = read_json(trial_path)
    stage(trial_path, artifact / "session/curiocity/trial.json")
    require((trial["case"], trial["agent"], trial["repeat"]) == (CASE, "claude-code", 1), "Unexpected trial identity")
    # Checked before any evaluator output: a trial that did not finish has none, and
    # reporting the missing file would hide the reason.
    require_finished(trial, "Trial")
    metrics = {m["name"]: m["value"] for ev in trial["evaluators"] for m in ev.get("metrics", [])}
    for metric in METRICS:
        require(metrics.get(metric) == 100, f"Missing or incomplete evaluator metric: {metric}")

    session = str(UUID(safe_file(run / "agent-session-id").read_text().strip()))
    with safe_file(trial_path.with_name("raw-transcript.jsonl")).open() as stream:
        first_id = next((row["sessionId"] for line in stream if (row := json.loads(line)).get("sessionId")), None)
    require(first_id == session, "Report session does not match the current engine transcript")
    controller = read_json(run / "session/controller-state.json")
    require(controller["endStatus"] == "done", "Incomplete report controller state")

    collector = runpy.run_path(str(SALEOR / "scripts/collect-results.py"))
    report = safe_file(run / "report.md").read_text()
    fields = collector["front_matter"](report)
    require(fields["run_id"] == "S-CC-06" and fields["status"] == "done", "Wrong or unfinished report")
    for field in [*collector["REQUIRED"], "verified_in_code", "t1_cost_usd", "t2_cost_usd"]:
        require(fields.get(field), f"Empty report field: {field}")
    timeline = re.findall(r"^\| \d+ \| [^|]+ \| ([\w-]+) \|", report, re.M)
    required = ["prompt", "T1"]
    if int(fields["hidden_asked"]) < int(fields["hidden_total"]):
        required.append("hidden-check")
    required.extend(["T2", "post-prompt"])
    require([kind for kind in timeline if kind in required] == required, "Incomplete report timeline")
    if controller.get("hiddenFixFollowups", 0) or controller.get("operatorFollowups", 0):
        require("follow-up" in timeline, "Missing follow-up in report timeline")

    judge = one((run / "session/judge-scores").glob("*"), "judge attempt folder")
    score_path = one(judge.glob("judge-small-storage-conditions-claude-code-S-CC-06-*.json"), "current judge score")
    state_path = judge / ".judge-controller-state.json"
    state = read_json(state_path)
    proof = state["validation"]
    require(state["endStatus"] == "done" and state["attempt"] and proof["id"] and proof["completedAt"],
            "Incomplete judge validation")
    score = read_json(score_path)["runs"]["rosetta-flow"]
    require(proof["scoreDigest"] == hashlib.sha256(score_path.read_bytes()).hexdigest(), "Judge score digest mismatch")
    require(isinstance(score["objections"], list), "Missing judge objections")
    for name in SCORES:
        require(float(fields["judge_" + name]) == score["totals"][name], f"Unpublished judge score: {name}")

    with safe_file(csv_path).open(newline="") as stream:
        row = one((r for r in csv.DictReader(stream) if r["_folder"] == FOLDER), "published CSV row")
    require(all(row.get(k) == v for k, v in fields.items()), "Published CSV differs from report")
    for key in ("first_pass_coverage", "rework_share", "usage_first", "usage_total", "time_first_min", "time_total_min"):
        row[key] = collector["num"](row[key])
    expected = collector["per_run_table"]([row])[-1]
    require(expected in safe_file(summary_path).read_text().splitlines(), "Published summary differs from CSV")

    for name in ["report.md", "agent-report.md", "agent-session-id", "isolation.txt", "tokens.md",
                 "saleor.diff", "saleor-dashboard.diff", "react-storefront.diff", "session/controller-state.json",
                 "session/usage-t1.json", "session/usage-t2.json", "session/step03-verification-reply.md",
                 "session/step03-verification.json",
                 f"session/{session}.jsonl"]:
        stage(run / name, artifact / name)
    for path in (run / "workspace-root").rglob("*"):
        if path.is_file() and path.suffix in {".md", ".json"}:
            stage(path, artifact / path.relative_to(run))
    stage(csv_path, artifact / "reports/runs.csv")
    stage(summary_path, artifact / "reports/summary.md")
    stage(score_path, artifact / "judge" / score_path.name)
    stage(state_path, artifact / "judge/controller-state.json")
    nested = one((run / "session/judge-session").glob("run-*/trials/judge/claude-code/1/trial.json"), "nested trial")
    require_finished(read_json(nested), "Judge trial")
    stage(nested, artifact / "judge/trial.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", type=Path, default=os.environ.get("BENCH_RUN_DIR") and Path(os.environ["BENCH_RUN_DIR"]),
                        help="the trial's BENCH_RUN_DIR (default: the BENCH_RUN_DIR environment variable)")
    parser.add_argument("--engine-out", type=Path, help="Curiocity output (default: <run-dir>/session/curiocity)")
    for name in ("engine-log", "artifact-dir"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    if not args.run_dir:
        parser.error("--run-dir or BENCH_RUN_DIR is required")
    engine_out = args.engine_out or args.run_dir / "session/curiocity"
    args.artifact_dir.mkdir(exist_ok=False)
    metadata = {k: os.environ.get(k) for k in ("GITHUB_SHA", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT")}
    try:
        if args.engine_log.is_file():
            stage(args.engine_log, args.artifact_dir / "engine.log")
        verify(engine_out, args.artifact_dir, args.run_dir)
        metadata["verified"] = True
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        metadata.update(verified=False, error=str(error))
        print(f"Verification failed: {error}", file=sys.stderr)
    (args.artifact_dir / "verification.json").write_text(json.dumps(metadata, indent=2) + "\n")
    return 0 if metadata["verified"] else 1


if __name__ == "__main__":
    sys.exit(main())
