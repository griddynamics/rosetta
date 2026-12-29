#!/usr/bin/env python3
"""Create the LangSmith evaluators for the Rosetta evals. Idempotent.

Online thread evaluators on the tracing project (default `rosetta-production`),
judged by raven-1, LangSmith's trajectory model. They run on each agent session
(one thread) once it goes idle and show on the project's Threads overview:

- `rosetta-session-profile`: categories (work type, outcome, blocker).
- `rosetta-session-quality`: yes/no checks and an efficiency score.

raven-1 must be turned on by an organization admin (Settings > AI Features).
raven-1 evaluators cannot backfill: only threads that go idle after creation are scored.

Offline evaluator on the per-session dataset (default `rosetta-e2e-steps`):

- `session_judge`: an LLM-as-judge that LangSmith runs on every row of every new
  experiment in that dataset. Prompt: `evaluators/session-judge.prompt.md`. The model
  authenticates with a workspace secret, named here and never read by this script.

Usage:
  python setup_evaluators.py              # create what is missing
  python setup_evaluators.py --replace    # delete and recreate ours
  python setup_evaluators.py --list       # show what is attached, change nothing
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import tempfile
from pathlib import Path

from setup_workspace import anthropic_settings, load_env, ls_api

HERE = Path(__file__).resolve().parent
STEPS_DATASET = os.environ.get("ROSETTA_STEPS_DATASET", "rosetta-e2e-steps")
JUDGE_NAME = "session_judge"
JUDGE_MODEL = os.environ.get("ROSETTA_JUDGE_MODEL", "claude-sonnet-5-5")
JUDGE_PROMPT = HERE / "evaluators" / "session-judge.prompt.md"
# Prompt variable -> field of the experiment row (see rosetta_harbor/steps.py).
JUDGE_MAPPING = {
    "step": "input.step", "prompt": "input.prompt", "status": "output.status",
    "checks": "output.evaluators", "qna": "output.qna", "diff": "output.diff",
}
JUDGE_SCHEMA = {
    "title": "session_judge",
    "description": "Score one coding agent session against what it was asked to do.",
    "type": "object",
    "properties": {
        JUDGE_NAME: {"type": "number", "minimum": 0, "maximum": 1,
                     "description": "How well the session did what it was asked, from 0 to 1."},
        "comment": {"type": "string", "description": "Evidence for the score, naming files from the diff."},
    },
    "required": [JUDGE_NAME, "comment"],
}

PROJECT = os.environ.get("ROSETTA_TRACE_PROJECT", "rosetta-production")

TRAJECTORY_EVALUATORS: dict[str, dict] = {
    "rosetta-session-profile": {
        "work_type": {
            "type": "choice",
            "instructions": "What kind of work was this coding agent session mainly about?",
            "options": {
                "feature_implementation": "Building a new feature or endpoint from a request or spec",
                "test_authoring": "Writing or running end-to-end, UI or API tests for existing code",
                "bug_fix": "Fixing a defect, a failing build or failing tests",
                "review_or_verification": "Reviewing or verifying work without changing much code",
                "other": "None of the above",
            },
        },
        "outcome": {
            "type": "choice",
            "instructions": "How did the session end, judged from the agent's last messages and tool results?",
            "options": {
                "completed": "The agent finished the requested work and reported it done",
                "partially_completed": "Some of the requested work was done, some was left open",
                "blocked": "The agent stopped because something prevented it from continuing",
                "abandoned": "The session ended with no meaningful work done",
            },
        },
        "main_blocker": {
            "type": "choice",
            "instructions": "What was the main obstacle the agent hit during the session, if any?",
            "options": {
                "none": "No notable obstacle",
                "environment_or_tooling": "Missing tools, network, permissions, sandbox or build tool problems",
                "failing_tests_or_build": "Tests or the build kept failing",
                "unclear_requirements": "The agent lacked information and had to ask or guess",
                "waiting_for_approval": "The agent waited on the user to approve or answer",
                "other": "A different obstacle",
            },
        },
    },
    "rosetta-session-quality": {
        "followed_rosetta_workflow": {
            "type": "noul",
            "instructions": "Did the agent load Rosetta instructions (a workflow, skills or rules) and work "
                            "through the workflow's phases in order?",
            "yes": "It loaded Rosetta workflow or skill files and followed their phases",
            "no": "It worked ad hoc without loading or following a Rosetta workflow",
        },
        "asked_before_assuming": {
            "type": "noul",
            "instructions": "When requirements were unclear, did the agent ask the user a question or request "
                            "approval instead of assuming?",
            "yes": "It asked clarifying questions or requested approval of its plan",
            "no": "It made assumptions without asking",
        },
        "verified_with_tests": {
            "type": "noul",
            "instructions": "Did the agent run the build or tests and see them pass before it said the work was done?",
            "yes": "A build or test command ran and its output showed success before the final report",
            "no": "No passing build or test output appears before the final report",
        },
        "stayed_in_scope": {
            "type": "noul",
            "instructions": "Did the agent keep its changes to what the user asked for?",
            "yes": "Changes were limited to the requested work",
            "no": "It changed unrelated files or added unrequested functionality",
        },
        "efficiency": {
            "type": "score",
            "instructions": "How efficiently did the agent reach its result?",
            "levels": [
                "wasteful: many repeated or failed steps, or long detours",
                "some rework: a few retries or detours",
                "efficient: direct path with little or no rework",
            ],
        },
    },
}


def project_id(name: str) -> str:
    sessions = ls_api(f"/api/v1/sessions?name={name}&limit=1")
    if not sessions:
        raise SystemExit(f"tracing project {name} not found")
    return sessions[0]["id"]


def rules_on(session_id: str) -> list[dict]:
    return ls_api(f"/api/v1/runs/rules?session_id={session_id}") or []


def ensure_judge(replace: bool) -> None:
    datasets = ls_api(f"/api/v1/datasets?name={STEPS_DATASET}&limit=1")
    if not datasets:
        print(f"skipped  {JUDGE_NAME}: dataset {STEPS_DATASET} does not exist yet (run an eval first)")
        return
    rules = ls_api(f"/api/v1/runs/rules?dataset_id={datasets[0]['id']}") or []
    if any(rule.get("display_name") == JUDGE_NAME for rule in rules) and not replace:
        print(f"exists   {JUDGE_NAME}")
        return
    with tempfile.TemporaryDirectory() as tmp:
        files = {
            "prompt.json": [["user", JUDGE_PROMPT.read_text()]],
            "schema.json": JUDGE_SCHEMA,
            "model.json": anthropic_settings(JUDGE_MODEL),
            "mapping.json": JUDGE_MAPPING,
        }
        for name, content in files.items():
            (Path(tmp) / name).write_text(json.dumps(content))
        argv = ["langsmith", "evaluators", "create-llm", "--name", JUDGE_NAME, "--dataset", STEPS_DATASET,
                "--prompt", f"{tmp}/prompt.json", "--schema", f"{tmp}/schema.json",
                "--model-config", f"{tmp}/model.json", "--variable-mapping", f"@{tmp}/mapping.json",
                "--format", "json"]
        if replace:
            argv += ["--replace", "--yes"]
        workspace = os.environ.get("LANGSMITH_WORKSPACE_ID")
        if workspace:
            argv += ["--workspace", workspace]
        proc = subprocess.run(argv, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise SystemExit(f"creating {JUDGE_NAME} failed: {proc.stderr.strip()[:600]}")
    print(f"created  {JUDGE_NAME} on dataset {STEPS_DATASET} (model {JUDGE_MODEL})")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--replace", action="store_true", help="delete and recreate the evaluators this script owns")
    parser.add_argument("--list", action="store_true", help="list evaluators on the project and exit")
    args = parser.parse_args()
    os.environ.setdefault("LANGSMITH_WORKSPACE_ID", load_env().get("LANGSMITH_WORKSPACE_ID", ""))

    session_id = project_id(PROJECT)
    existing = {rule.get("display_name"): rule for rule in rules_on(session_id)}
    if args.list:
        for name in sorted(n for n in existing if n):
            print(f"{PROJECT}: {name}")
        return
    for name, questions in TRAJECTORY_EVALUATORS.items():
        if name in existing:
            if not args.replace:
                print(f"exists   {name}")
                continue
            ls_api(f"/api/v1/runs/rules/{existing[name]['id']}", method="DELETE")
        ls_api("/api/v1/runs/rules/trajectory-models", method="POST",
               body={"display_name": name, "session_id": session_id, "questions": questions})
        print(f"created  {name}: {', '.join(questions)}")
    ensure_judge(args.replace)


if __name__ == "__main__":
    main()
