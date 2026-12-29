#!/usr/bin/env python3
"""Run the Rosetta evals: Harbor + Curiocity in LangSmith sandboxes, results in LangSmith.

    venv/bin/python tests/langsmith-evals/run_eval.py                      # both harnesses
    venv/bin/python tests/langsmith-evals/run_eval.py --harness codex
    venv/bin/python tests/langsmith-evals/run_eval.py --quick              # implementation + verifier only
    venv/bin/python tests/langsmith-evals/run_eval.py --ref v3.1.0 --ref-type tag --attempts 3

What it does:
  1. loads `.env` next to this file (see env.template);
  2. builds a clean environment for Harbor: no ambient ANTHROPIC_*/OPENAI_* variables, so
     no key from the developer's shell can reach a sandbox;
  3. applies the command-line choices to `job.yaml` and writes one resolved job config
     per harness;
  4. runs one `harbor run` per harness, side by side, with the LangSmith plugin. Each
     publishes its own experiment on the shared dataset: one run per trial, one feedback
     score per verifier metric, and token counts.
"""
from __future__ import annotations

import argparse
import os
import re
import json
import subprocess
import sys
import time
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
HARNESSES = ("claude-code", "codex")
# Host variables Harbor needs. Everything else from the shell is dropped on purpose.
PASSTHROUGH = ("PATH", "HOME", "USER", "LANG", "LC_ALL", "TERM", "TMPDIR", "SSL_CERT_FILE",
               "REQUESTS_CA_BUNDLE", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY")
REF_PATTERN = re.compile(r"^[A-Za-z0-9._/-]+$")


def load_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            name, value = line.split("=", 1)
            values[name.strip()] = value.strip().strip('"').strip("'")
    return values


def build_env(dotenv: dict[str, str], args: argparse.Namespace) -> dict[str, str]:
    env = {name: os.environ[name] for name in PASSTHROUGH if name in os.environ}
    env.update(dotenv)
    missing = [name for name in ("LANGSMITH_WORKSPACE_ID", "ROSETTA_EVAL_KEY") if not env.get(name)]
    if missing:
        sys.exit(f"Missing {', '.join(missing)}. Run setup_workspace.py or fill in {HERE / '.env'}.")
    # The eval key is workspace-scoped: Harbor uses it to create sandboxes and to publish
    # the experiment, the sandboxes use it for the gateway and for traces.
    env.setdefault("LANGSMITH_API_KEY", env["ROSETTA_EVAL_KEY"])
    env.setdefault("LANGSMITH_ENDPOINT", "https://api.smith.langchain.com")
    env.setdefault("HARBOR_LANGSMITH_DATASET", args.dataset)
    if not args.no_langsmith:
        # Second experiment with one row per agent session (rosetta_harbor/steps.py).
        env["ROSETTA_STEPS_DATASET"] = args.steps_dataset
    env["ROSETTA_REF"] = args.ref
    # rosetta_harbor is imported by Harbor from this directory.
    env["PYTHONPATH"] = str(HERE)
    return env


def build_job(args: argparse.Namespace, harness: str, job_name: str) -> dict:
    job = yaml.safe_load((HERE / "job.yaml").read_text())
    job["agents"] = [a for a in job["agents"] if a["kwargs"]["harness"] == harness]
    for agent in job["agents"]:
        if args.skip_e2e:
            agent["kwargs"]["skip_e2e"] = True
        if args.session_timeout:
            agent["kwargs"]["session_timeout_sec"] = args.session_timeout
    kwargs = job["environment"]["kwargs"]
    kwargs["git_mount_ref"] = args.ref
    kwargs["git_mount_ref_type"] = args.ref_type
    job["n_attempts"] = args.attempts
    job["job_name"] = job_name
    if args.task:
        job["datasets"][0]["task_names"] = [args.task]
    return job


def attach_check_details(job_dir: Path, experiment: str, env: dict[str, str]) -> None:
    """Put the verifier's details on its scores as feedback comments.

    Harbor's LangSmith plugin publishes scores only. The judge's rationale and the
    tail of each check's output stay in the trial's `verifier/details.json`. Best effort: a failure here never fails the run.
    """
    try:
        from langsmith import Client

        client = Client(api_key=env["LANGSMITH_API_KEY"])
        runs = {run.name: run.id for run in client.list_runs(project_name=experiment, is_root=True)}
        for details in sorted(job_dir.glob("*/verifier/details.json")):
            run_id = runs.get(details.parent.parent.name)
            notes = json.loads(details.read_text())
            notes["judge_score"] = notes.get("judge")
            if not run_id:
                continue
            for feedback in client.list_feedback(run_ids=[run_id]):
                note = str(notes.get(feedback.key) or "").strip()
                if note and not feedback.comment:
                    client.update_feedback(feedback.id, comment=note[-4000:] if feedback.key != "judge_score" else note[:4000])
            print(f"{experiment}: check details attached to {details.parent.parent.name}")
    except Exception as exc:  # noqa: BLE001
        print(f"{experiment}: check details not attached ({type(exc).__name__}: {exc})")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--harness", choices=(*HARNESSES, "all"), default="all")
    parser.add_argument("--ref", default="main", help="Rosetta branch or tag to mount (default: main)")
    parser.add_argument("--ref-type", choices=("branch", "tag"), default="branch")
    parser.add_argument("--attempts", type=int, default=1, help="trials per harness and task")
    parser.add_argument("--task", help="run one task by name, e.g. rosetta/health-endpoint")
    parser.add_argument("--dataset", default="rosetta-e2e", help="LangSmith dataset name")
    parser.add_argument("--steps-dataset", default="rosetta-e2e-steps",
                        help="LangSmith dataset of the per-session experiment")
    parser.add_argument("--job-name")
    parser.add_argument("--session-timeout", type=int, help="seconds per Curiocity session")
    parser.add_argument("--quick", action="store_true",
                        help="fast check of the whole pipeline: implementation session and verifier only "
                             "(no e2e or fix session); about a third of the full run time")
    parser.add_argument("--skip-e2e", action="store_true", help="stop after the implementation session")
    parser.add_argument("--no-langsmith", action="store_true", help="do not publish an experiment")
    parser.add_argument("--print-config", action="store_true", help="print the resolved job and exit")
    args = parser.parse_args()
    if args.quick:
        args.skip_e2e = True
        args.job_name = args.job_name or time.strftime("rosetta-quick-%Y%m%d-%H%M%S")
    if not REF_PATTERN.match(args.ref):
        parser.error("--ref may hold letters, digits, '.', '_', '/' and '-' only")

    env = build_env(load_env_file(HERE / ".env"), args)
    run_name = args.job_name or time.strftime("rosetta-%Y%m%d-%H%M%S")
    harnesses = HARNESSES if args.harness == "all" else (args.harness,)
    jobs_dir = HERE / "jobs"
    jobs_dir.mkdir(exist_ok=True)
    harbor = Path(sys.executable).with_name("harbor")

    # One Harbor job per harness, run side by side. Each publishes its own LangSmith
    # experiment on the same dataset, so the harnesses compare column by column.
    running = []
    for harness in harnesses:
        job_name = f"{run_name}-{harness}"
        config = jobs_dir / f"{job_name}.job.yaml"
        config.write_text(yaml.safe_dump(build_job(args, harness, job_name), sort_keys=False))
        argv = [str(harbor), "run", "--config", str(config), "--yes"]
        if not args.no_langsmith:
            argv += ["--plugin", "langsmith"]
        if args.print_config:
            argv.append("--print-config")
        print("+", " ".join(argv), flush=True)
        job_env = {**env, "HARBOR_LANGSMITH_EXPERIMENT": job_name}
        if args.print_config or len(harnesses) == 1:
            running.append((job_name, subprocess.Popen(argv, cwd=HERE, env=job_env), None))
        else:
            log = (jobs_dir / f"{job_name}.log").open("w")
            running.append((job_name, subprocess.Popen(argv, cwd=HERE, env=job_env, stdout=log,
                                                       stderr=subprocess.STDOUT), log))
            print(f"  log: {log.name}", flush=True)

    code = 0
    for job_name, process, log in running:
        code = process.wait() or code
        if log:
            log.close()
            print(f"{job_name}: harbor exit {process.returncode}", flush=True)
    if args.print_config:
        return code

    job_dirs = [str(jobs_dir / name) for name, _, _ in running]
    subprocess.run([sys.executable, str(HERE / "report.py"), *job_dirs], check=False)
    if not args.no_langsmith:
        for name, _, _ in running:
            attach_check_details(jobs_dir / name, name, env)
        print(f"\nLangSmith: dataset '{env['HARBOR_LANGSMITH_DATASET']}' -> experiments "
              + ", ".join(name for name, _, _ in running)
              + f"; dataset '{env['ROSETTA_STEPS_DATASET']}' -> one row per session in "
              + ", ".join(f"{name}-steps" for name, _, _ in running)
              + f"; session traces under the coding agent '{env.get('ROSETTA_AGENT_ID', 'rosetta')}'.")
    return code


if __name__ == "__main__":
    sys.exit(main())
