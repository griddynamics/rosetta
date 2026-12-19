#!/usr/bin/env python3
"""Runs inside the eval sandbox. Standard library only.

The Harbor agent (`agent.py`) uploads this file and calls it once per step:

  sandbox_driver.py prepare             install Rosetta + tracing for the harness
  sandbox_driver.py session impl|e2e|fix   run one fresh agent session through Curiocity
  sandbox_driver.py summary             print the per-step token table as JSON

Each session is a new Curiocity run, so a new agent session. The workspace of one
session is the source of the next, so `e2e` and `fix` see what `impl` produced.

Configuration comes from the environment (see `agent.py`); no secret is written to
disk except the two values the agent CLIs must read from their own config.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path.home() / "rosetta-eval"
ASSETS = ROOT / "assets"
RESULTS = ROOT / "results"
STATE = ROOT / "state.json"
TOOLCHAIN_CODEX_SEED = Path("/opt/codex-seed")
TRACING_PLUGIN = Path("/opt/langsmith-claude-code-plugins/plugins/langsmith-tracing")

HARNESS = os.environ.get("ROSETTA_HARNESS", "claude-code")
GATEWAY = os.environ.get("ROSETTA_GATEWAY_URL", "https://gateway.smith.langchain.com")
CONFIG_PREFIX = os.environ.get("ROSETTA_MODEL_CONFIG_PREFIX", "rosetta-")
MOUNT = Path(os.environ.get("ROSETTA_MOUNT_PATH", "/mnt/mounts/rosetta"))
REPO_URL = os.environ.get("ROSETTA_REPO_URL", "https://github.com/griddynamics/rosetta.git")
REPO_REF = os.environ.get("ROSETTA_REF", "main")
AGENT_MODEL = os.environ.get("ROSETTA_AGENT_MODEL", "")
AGENT_EFFORT = os.environ.get("ROSETTA_AGENT_EFFORT", "")
HARNESS_MODEL = os.environ.get("ROSETTA_HARNESS_MODEL", "claude-sonnet-5-5")
# Tracing project of the LangSmith coding agent's Production environment.
TRACE_PROJECT = os.environ.get("ROSETTA_TRACE_PROJECT") or f"{os.environ.get('LANGSMITH_AGENT_ID', 'rosetta')}-production"
SESSION_TIMEOUT = int(os.environ.get("ROSETTA_SESSION_TIMEOUT_SEC", "2400"))

# Steps whose tokens count as "the cost of the implementation" (flow steps 1-7 and 9).
MEASURED_STEPS = ("impl", "fix")


def case() -> dict:
    """The task's `curiocity/case.json`: the fixture to start from and the Curiocity
    evaluators of each session. Everything task-specific the driver needs is in there."""
    return json.loads((ASSETS / "case.json").read_text())


def custom(model: str) -> str:
    """Gateway id of the saved model configuration for a provider model id."""
    return f"custom/{CONFIG_PREFIX}{model}"


def run(argv: list[str], **kwargs) -> subprocess.CompletedProcess:
    print("+", " ".join(argv), flush=True)
    return subprocess.run(argv, check=False, **kwargs)


DIFF_NOISE = re.compile(
    r"(^|/)(node_modules|target|build|dist|\.git|\.m2|\.npm|coverage|playwright-report|test-results)/"
    r"|\.(log|lock|png|jpg|jpeg|gif|ico|jar|class|map|zip|pdf)$|(^|/)package-lock\.json$")


def compact_diff(path: Path, limit: int = 60000, per_file: int = 8000) -> str:
    """The session's workspace diff for a judge: source files only, each one capped.

    Curiocity's `workspace.diff` is a `diff -ruN` of two directories and is mostly
    build output and logs. Paths are shortened to be relative to the workspace, and
    files that were left out are listed at the end so the judge knows they exist.
    """
    if not path.is_file():
        return ""
    kept: list[str] = []
    skipped: list[str] = []
    used = 0
    for chunk in re.split(r"(?m)^(?=diff -ruN )", path.read_text(errors="replace")):
        header = re.match(r"diff -ruN \S+ \S*?/curiocity-ws-[^/]+/(\S+)", chunk)
        if not header:
            continue
        name = header.group(1)
        if DIFF_NOISE.search(name) or used >= limit:
            skipped.append(name)
            continue
        body = "\n".join(line for line in chunk.splitlines()[1:]
                         if not line.startswith(("--- ", "+++ ", "Binary files ", "Only in ")))
        if len(body) > per_file:
            body = body[:per_file] + f"\n[... file diff cut at {per_file} of {len(body)} characters]"
        kept.append(f"### {name}\n{body}")
        used += len(body)
    text = "\n\n".join(kept)
    if skipped:
        named = [name for name in skipped if not re.search(r"(^|/)(node_modules|target|build|dist)/", name)]
        text += (f"\n\n### Left out: {len(skipped)} files (dependencies, build output, logs, binaries, "
                 "or past the size limit)\n" + "\n".join(named[:30]))
    return text


def load_state() -> dict:
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def save_state(state: dict) -> None:
    STATE.write_text(json.dumps(state, indent=2))


MOUNT_BUDGET_SEC = 240


def from_mount(local: Path, plugin: str, fixture: str) -> str | None:
    """Copy the plugin and the fixture from the Git mount to local disk. Commit, or None.

    Reads from the mount are fetched on demand and have hung for minutes in some
    sandboxes, so every read is time-boxed and the caller falls back to a clone.
    """
    try:
        probe = subprocess.run(["ls", str(MOUNT / "plugins" / plugin)], capture_output=True, timeout=60)
        if probe.returncode != 0:
            return None
        (local / "plugins").mkdir(parents=True, exist_ok=True)
        (local / fixture).parent.mkdir(parents=True, exist_ok=True)
        for source, target in ((MOUNT / "plugins" / plugin, local / "plugins" / plugin),
                               (MOUNT / fixture, local / fixture)):
            print(f"+ copy {source} from the mount", flush=True)
            if run(["cp", "-R", str(source), str(target)], timeout=MOUNT_BUDGET_SEC).returncode != 0:
                return None
        head = subprocess.run(["git", "-C", str(MOUNT), "rev-parse", "HEAD"],
                              capture_output=True, text=True, timeout=60)
        return head.stdout.strip() or "unknown"
    except subprocess.TimeoutExpired:
        print("! the Git mount did not answer in time", flush=True)
        return None


def rosetta_source() -> tuple[Path, bool, str | None]:
    """The Rosetta under test on local disk: (path, came from the Git mount, commit)."""
    plugin = "rosetta-claude" if HARNESS == "claude-code" else "rosetta-codex"
    local = ROOT / "rosetta-src"
    shutil.rmtree(local, ignore_errors=True)
    commit = from_mount(local, plugin, case()["fixture"])
    if commit:
        return local, True, None if commit == "unknown" else commit
    print("+ falling back to a shallow clone", flush=True)
    shutil.rmtree(local, ignore_errors=True)
    result = run(["git", "clone", "--quiet", "--depth", "1", "--branch", REPO_REF, REPO_URL, str(local)])
    if result.returncode != 0:
        raise SystemExit("could not get the Rosetta repository (mount unusable, clone failed)")
    head = subprocess.run(["git", "-C", str(local), "rev-parse", "HEAD"], capture_output=True, text=True)
    return local, False, head.stdout.strip() or None


def rewrite_models(files: list[Path], pattern: str) -> None:
    """Point every pinned model at its saved gateway configuration.

    The plugins pin provider model ids (`claude-opus-5-5`, `gpt-6.2-sol`). The gateway
    serves them as `custom/<prefix><id>`, so only the id is rewritten; which agent uses
    which model tier stays exactly as Rosetta ships it.
    """
    regex = re.compile(pattern, re.MULTILINE)
    for path in files:
        text = path.read_text()
        path.write_text(regex.sub(lambda m: m.group(1) + custom(m.group(2)) + m.group(3), text))


def skip_claude_first_run() -> None:
    """Mark Claude Code's first-run screens as done in this fresh home.

    A new home opens on the theme picker, asks whether to use the API key from the
    environment, and asks whether to trust the workspace folder. Curiocity types its
    prompt into the session, so the session must already be past all three.
    """
    config = Path.home() / ".claude.json"
    data = json.loads(config.read_text()) if config.exists() else {}
    data.update(hasCompletedOnboarding=True, theme="dark")
    # Curiocity unpacks each trial workspace under TMPDIR (set to ROOT/tmp in `session`).
    # Trust is inherited from a parent folder, so the "Trust this folder?" dialog,
    # whose default answer is "No, exit", does not open.
    projects = data.setdefault("projects", {})
    for folder in (ROOT, ROOT / "tmp"):
        projects.setdefault(str(folder), {})["hasTrustDialogAccepted"] = True
    key = os.environ.get("ANTHROPIC_API_KEY", "")
    if key:
        # Claude Code records an approved key by its last 20 characters.
        data.setdefault("customApiKeyResponses", {})["approved"] = [key[-20:]]
    config.write_text(json.dumps(data, indent=2))
    config.chmod(0o600)


def prepare_claude(source: Path) -> dict:
    skip_claude_first_run()
    plugin = ROOT / "plugins" / "rosetta-claude"
    shutil.copytree(source / "plugins" / "rosetta-claude", plugin, dirs_exist_ok=True)
    rewrite_models(sorted((plugin / "agents").glob("*.md")), r"^(model:\s*)(claude-[a-z0-9.-]+)(\s*)$")
    return {
        "provision": {"plugins": [
            {"name": "rosetta", "path": str(plugin)},
            {"name": "langsmith-tracing", "path": str(TRACING_PLUGIN)},
        ]},
        "profile": {"envSet": {
            # Not secrets. Curiocity strips ambient ANTHROPIC_* from the agent env and
            # forwards only ANTHROPIC_API_KEY, so the gateway route is set explicitly.
            "ANTHROPIC_BASE_URL": GATEWAY,
            "ANTHROPIC_DEFAULT_OPUS_MODEL": custom("claude-opus-5-5"),
            "ANTHROPIC_DEFAULT_SONNET_MODEL": custom("claude-sonnet-5-5"),
            "ANTHROPIC_DEFAULT_HAIKU_MODEL": custom("claude-haiku-5-5"),
        }},
        "plugins": ["rosetta", "langsmith-tracing"],
        "hook_manifest": str(plugin / "hooks" / "hooks.json"),
    }


def prepare_codex(source: Path) -> dict:
    plugin = source / "plugins" / "rosetta-codex"
    seed = ROOT / "codex-seed"
    shutil.copytree(TOOLCHAIN_CODEX_SEED, seed, dirs_exist_ok=True, symlinks=True)
    shutil.copytree(plugin / ".codex" / "agents", seed / "agents", dirs_exist_ok=True)
    shutil.copy2(plugin / ".codex" / "hooks.json", seed / "hooks.json")
    # Skills, rules and workflows: Codex discovers them under ~/.agents.
    shutil.copytree(plugin / ".agents", Path.home() / ".agents", dirs_exist_ok=True)
    rewrite_models(sorted((seed / "agents").glob("*.toml")), r'^(model\s*=\s*")(gpt-[a-z0-9.-]+)(")')
    config = seed / "config.toml"
    existing = config.read_text() if config.exists() else ""
    config.write_text(
        'model_provider = "langsmith-gateway"\n\n'
        + existing
        + '\n[model_providers.langsmith-gateway]\n'
        + 'name = "LangSmith Gateway"\n'
        + f'base_url = "{GATEWAY}/v1"\n'
        + 'env_key = "ROSETTA_EVAL_KEY"\n'
        + 'wire_api = "responses"\n'
        + 'supports_websockets = false\n'
        # Curiocity starts Codex with `--sandbox workspace-write`, which blocks network
        # and local sockets by default. The agent must download Maven and npm packages
        # and start the app to test it; the trial already runs in its own sandbox.
        + '\n[sandbox_workspace_write]\nnetwork_access = true\n'
    )
    return {
        "provision": {"plugins": []},
        "profile": {"codexHomeSeed": str(seed)},
        "plugins": ["rosetta", "tracing"],
        "hook_manifest": None,
    }


def prepare() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    (ROOT / "tmp").mkdir(exist_ok=True)
    source, mounted, commit = rosetta_source()
    harness = prepare_claude(source) if HARNESS == "claude-code" else prepare_codex(source)
    profile = dict(harness["profile"])
    if AGENT_MODEL:
        profile["agentModel"] = custom(AGENT_MODEL)
    if AGENT_EFFORT:
        profile["agentEffort"] = AGENT_EFFORT
    harness_model = f"anthropic/{custom(HARNESS_MODEL)}"
    (ROOT / "curiocity.config.json").write_text(json.dumps({
        "models": {"fast": harness_model, "workhorse": harness_model, "judge": harness_model},
        "codingagents": {HARNESS: profile},
        "provision": harness["provision"],
        "concurrency": 1,
        "gate": {"minScore": 0, "minPassRate": 0, "maxStddev": 100},
    }, indent=2))
    save_state({
        "harness": HARNESS,
        "rosetta_source": str(source),
        "rosetta_mounted": mounted,
        "rosetta_ref": REPO_REF,
        "rosetta_commit": commit,
        "plugins": harness["plugins"],
        "hook_manifest": harness["hook_manifest"],
        "workspace": None,
        "sessions": {},
        # Where the session traces go and how to find this trial's among them.
        "trace_project": TRACE_PROJECT,
        "trial_name": os.environ.get("ROSETTA_TRIAL_NAME", ""),
        "job_name": os.environ.get("ROSETTA_JOB_NAME", ""),
    })
    print(json.dumps(load_state(), indent=2))


def session_prompt(step: str) -> str:
    text = (ASSETS / f"{step}.prompt.md").read_text().strip()
    if step == "impl":
        instruction = (ASSETS / "instruction.md").read_text().strip()
        # Rosetta workflows are slash commands on Claude Code and skills on Codex.
        return ("/coding-flow " if HARNESS == "claude-code" else "$coding-flow ") + text.replace("{instruction}", instruction)
    return text


def session_evaluators(step: str, state: dict) -> list[dict]:
    evaluators = list(case().get("evaluators", {}).get(step, []))
    if step == "impl" and state.get("hook_manifest"):
        # Did Rosetta's own hooks run? Curiocity can check this for Claude Code only.
        evaluators.append({"use": "hook-transcript-check", "pluginManifest": state["hook_manifest"]})
    return evaluators


def session(step: str) -> None:
    state = load_state()
    case_dir = ROOT / "cases" / step / f"rosetta-{step}"
    shutil.rmtree(case_dir.parent, ignore_errors=True)
    case_dir.mkdir(parents=True)
    (case_dir / "prompt.md").write_text(session_prompt(step) + "\n")
    shutil.copy2(ASSETS / "qna.md", case_dir / "qna.md")
    (case_dir / "evaluation.md").write_text("Scored by the Harbor verifier in a separate session.\n")
    (case_dir / "config.json").write_text(json.dumps({
        "agents": [HARNESS], "timeoutSec": SESSION_TIMEOUT, "repeats": 1,
        "evaluators": session_evaluators(step, state), "combiner": "gated-mean",
    }, indent=2))
    if state.get("workspace"):
        shutil.make_archive(str(case_dir / "src"), "zip", state["workspace"])
    else:
        shutil.copy2(Path(state["rosetta_source"]) / case()["fixture"], case_dir / "src.zip")

    metadata = json.dumps({
        "rosetta_step": step, "harness": HARNESS, "rosetta_ref": state.get("rosetta_ref"),
        "rosetta_commit": state.get("rosetta_commit"),
        "harbor_trial": os.environ.get("ROSETTA_TRIAL_NAME", ""),
        "harbor_job": os.environ.get("ROSETTA_JOB_NAME", ""),
    })
    env = {
        **os.environ,
        "TMPDIR": str(ROOT / "tmp"),  # workspaces under $HOME, where ~/.agents is found
        "IS_SANDBOX": "1",
        # Curiocity's own LLM roles (question answering) also go through the gateway.
        "CURIOCITY_ANTHROPIC_BASE_URL": f"{GATEWAY}/v1",
        "TRACE_TO_LANGSMITH": "true",
        # Custom fields on every traced run, so sessions filter by step, harness and trial.
        ("CC_LANGSMITH_METADATA" if HARNESS == "claude-code" else "LANGSMITH_CODEX_METADATA"): metadata,
    }
    if HARNESS == "claude-code":
        # The Claude Code tracing plugin did not route by LANGSMITH_AGENT_ID alone in the
        # sandbox (traces went to its default `claude-code` project), so it is pointed at
        # the agent's Production project by name. Codex routes by LANGSMITH_AGENT_ID.
        env["CC_LANGSMITH_PROJECT"] = TRACE_PROJECT
    out = RESULTS / step
    shutil.rmtree(out, ignore_errors=True)
    result = run([
        "curiocity", "run", "--source", str(case_dir.parent), "--config", str(ROOT / "curiocity.config.json"),
        "--out", str(out), "--agent", HARNESS, "--timeout", str(SESSION_TIMEOUT),
        "--keep-workspace", "--collect-cost",
    ], env=env, cwd=str(ROOT))

    trials = sorted(out.glob("run-*/trials/*/*/*/trial.json"))
    trial = json.loads(trials[-1].read_text()) if trials else {}
    workspace = trial.get("workspacePath")
    if workspace and Path(workspace).is_dir():
        state["workspace"] = workspace
    report = Path(state["workspace"] or "/nonexistent") / "E2E-REPORT.md"
    e2e_pass = None
    if step in ("e2e", "fix") and report.is_file():
        match = re.search(r"E2E_RESULT:\s*(PASS|FAIL)", report.read_text())
        e2e_pass = match.group(1) == "PASS" if match else None
    cost = trial.get("cost") or {}
    state["sessions"][step] = {
        "exit_code": result.returncode,
        "status": trial.get("status"),
        "trial_json": str(trials[-1]) if trials else None,
        "turns": (trial.get("turnMetrics") or {}).get("turnsTotal"),
        "questions_answered": len(trial.get("qna") or []),
        "agent_model": (trial.get("agentModel") or {}).get("observed"),
        "tokens": {role: cost.get(role) for role in ("agent", "fast", "workhorse") if cost.get(role)},
        "wall_ms": (trial.get("timings") or {}).get("totalMs"),
        "evaluators": [{"id": e.get("id"), "pass": e.get("pass"), "details": e.get("details")}
                       for e in trial.get("evaluators") or []],
        "metrics": trial.get("metrics"),
        "e2e_pass": e2e_pass,
        # Evidence for the LangSmith-side judge on the per-session experiment row.
        "qna": [{"question": str(q.get("question", ""))[:1500], "answer": str(q.get("answer", ""))[:1500]}
                for q in (trial.get("qna") or [])[:20] if isinstance(q, dict)],
        "diff": compact_diff(trials[-1].with_name("workspace.diff")) if trials else "",
    }
    save_state(state)
    print(json.dumps({k: v for k, v in state["sessions"][step].items() if k != "diff"}, indent=2))
    screen = trials[-1].with_name("screen.log") if trials else None
    if result.returncode != 0 and screen and screen.is_file():
        # The last screen the agent showed is the fastest way to see why a session stopped.
        print("--- last terminal screen ---\n" + screen.read_text(errors="replace")[-3000:], file=sys.stderr)


def summary() -> None:
    state = load_state()
    totals = {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0}
    for step in MEASURED_STEPS:
        agent = ((state.get("sessions") or {}).get(step) or {}).get("tokens", {}).get("agent") or {}
        for key in totals:
            totals[key] += int(agent.get(key) or 0)
    state["measured_steps"] = list(MEASURED_STEPS)
    state["measured_agent_tokens"] = totals
    save_state(state)
    print(json.dumps(state))


def main() -> int:
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "prepare":
        prepare()
    elif command == "session" and len(sys.argv) == 3 and sys.argv[2] in ("impl", "e2e", "fix"):
        session(sys.argv[2])
    elif command == "summary":
        summary()
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
