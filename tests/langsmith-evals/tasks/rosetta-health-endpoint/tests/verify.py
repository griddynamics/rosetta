#!/usr/bin/env python3
"""Verifier for the health-endpoint task (flow step 10). Standard library only.

Scores the workspace the agent sessions left behind and writes one number per metric
to /logs/verifier/reward.json. Harbor's LangSmith plugin turns each key into a
feedback score on the experiment.

  build_tests_pass     ./mvnw test exits 0
  api_health           the app boots and GET /api/health returns 200 {"status":"UP"}
  ui_build             the React frontend installs and builds
  plugins_exactly_two  the session was provisioned with exactly Rosetta + LangSmith tracing
  rosetta_hooks_fired  Rosetta's own hooks ran in the session (Claude Code only)
  e2e_session_pass     the agent's end-to-end test session reported PASS
  judge_score          LLM judge on tests/evaluation.md, 0..1, a fresh model call
  reward               judge_score when both gates (build_tests_pass, api_health) pass, else 0
"""
from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

STATE = Path.home() / "rosetta-eval" / "state.json"
OUT = Path("/logs/verifier")
GATEWAY = os.environ.get("ROSETTA_GATEWAY_URL", "https://gateway.smith.langchain.com")
JUDGE_MODEL = os.environ.get("ROSETTA_JUDGE_MODEL", "custom/rosetta-claude-sonnet-5-5")
RUBRIC = Path(__file__).with_name("evaluation.md")
ARTIFACT_GLOBS = ("plans/**/*.md", "docs/*.md", "agents/*.md", "E2E-REPORT.md",
                  "**/src/main/java/**/*Health*.java", "**/src/test/**/*Health*.java")


def sh(command: str, cwd: Path, timeout: int) -> tuple[int, str]:
    try:
        proc = subprocess.run(command, shell=True, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout + proc.stderr)[-4000:]
    except subprocess.TimeoutExpired:
        return 124, f"timed out after {timeout}s"


def find_dir(workspace: Path, marker: str, name_hint: str | None = None) -> Path | None:
    hits = [p.parent for p in workspace.rglob(marker) if "node_modules" not in p.parts and "target" not in p.parts]
    if name_hint:
        hinted = [p for p in hits if name_hint in p.name]
        hits = hinted or hits
    return min(hits, key=lambda p: len(p.parts)) if hits else None


def check_build(server: Path | None) -> tuple[float, str]:
    if server is None:
        return 0.0, "no Maven module found"
    # `sh mvnw`, not `./mvnw`: an agent may leave the wrapper without its executable bit.
    code, tail = sh("sh ./mvnw -q -Dstyle.color=never test", server, 1200)
    return (1.0 if code == 0 else 0.0), tail


def check_health(server: Path | None) -> tuple[float, str]:
    if server is None:
        return 0.0, "no Maven module found"
    log = OUT / "spring-boot.log"
    with log.open("w") as fh:
        app = subprocess.Popen("sh ./mvnw -q -Dstyle.color=never spring-boot:run", shell=True, cwd=server,
                               stdout=fh, stderr=subprocess.STDOUT, start_new_session=True)
    detail = "the app did not answer within 300s"
    score = 0.0
    try:
        deadline = time.time() + 300
        while time.time() < deadline and app.poll() is None:
            try:
                with urllib.request.urlopen("http://localhost:8080/api/health", timeout=5) as resp:
                    body = resp.read().decode()
                    ok = resp.status == 200 and re.search(r'"status"\s*:\s*"UP"', body) is not None
                    score, detail = (1.0 if ok else 0.0), f"HTTP {resp.status} {body[:200]}"
                    break
            except urllib.error.HTTPError as exc:
                detail = f"HTTP {exc.code}"
                break
            except OSError:
                time.sleep(3)
    finally:
        try:
            os.killpg(app.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    return score, detail


def check_ui(workspace: Path) -> tuple[float, str]:
    for package in sorted(workspace.rglob("package.json"), key=lambda p: len(p.parts)):
        if "node_modules" in package.parts:
            continue
        if '"react"' in package.read_text(errors="ignore"):
            code, tail = sh("(npm ci --silent || npm install --silent) && "
                            "CI=false NODE_OPTIONS=--max-old-space-size=2048 npm run build --silent",
                            package.parent, 1200)
            return (1.0 if code == 0 else 0.0), tail
    return 0.0, "no React package.json found"


def read_capped(path: Path, cap: int) -> str:
    text = path.read_text(errors="replace")
    return text if len(text) <= cap else text[:cap] + f"\n… [{len(text) - cap} more characters cut]"


def judge(workspace: Path, state: dict, facts: dict) -> tuple[float | None, str]:
    key = os.environ.get("ROSETTA_EVAL_KEY")
    if not key:
        return None, "ROSETTA_EVAL_KEY not set"
    parts = [f"# Rubric\n{RUBRIC.read_text()}", "# Deterministic check results\n" + json.dumps(facts, indent=2)]
    for step, session in (state.get("sessions") or {}).items():
        trial = Path(session.get("trial_json") or "/nonexistent")
        if not trial.is_file():
            continue
        data = json.loads(trial.read_text())
        parts.append(f"# Session `{step}`: questions the agent asked and the answers it got\n"
                     + json.dumps(data.get("qna") or [], indent=2)[:8000])
        for name, cap in (("workspace.diff", 60000), ("views/tools.md", 30000), ("views/skills.md", 8000)):
            view = trial.parent / name
            if view.is_file():
                parts.append(f"# Session `{step}`: {name}\n{read_capped(view, cap)}")
    seen: set[Path] = set()
    for pattern in ARTIFACT_GLOBS:
        for path in sorted(workspace.glob(pattern)):
            if path.is_file() and path not in seen and "node_modules" not in path.parts:
                seen.add(path)
                parts.append(f"# Artifact {path.relative_to(workspace)}\n{read_capped(path, 12000)}")
    prompt = ("\n\n".join(parts))[:400000] + (
        "\n\n# Output format\nReply with one JSON object and nothing else: "
        '{"score": <integer 0-100>, "rationale": "<short text>"}')
    body = {
        "model": JUDGE_MODEL, "max_tokens": 3000,
        "system": "You are a strict, evidence-based judge of a coding agent's work. Score only from the "
                  "material given. Reply with one JSON object: {\"score\": <0-100>, \"rationale\": \"...\"}.",
        "messages": [{"role": "user", "content": prompt}],
    }
    request = urllib.request.Request(
        f"{GATEWAY}/v1/messages", data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "X-Api-Key": key, "anthropic-version": "2023-06-01"},
    )
    try:
        with urllib.request.urlopen(request, timeout=300) as resp:
            reply = json.loads(resp.read())
    except (urllib.error.URLError, TimeoutError) as exc:
        return None, f"judge call failed: {exc}"
    text = "".join(block.get("text", "") for block in reply.get("content", []))
    match = re.search(r"\{.*\}", text, re.DOTALL)
    try:
        verdict = json.loads(match.group(0)) if match else {}
        score = max(0.0, min(100.0, float(verdict["score"]))) / 100
    except (ValueError, KeyError, TypeError):
        # The rubric asks for a prose report, and the judge sometimes writes only that.
        prose = re.search(r"score\W{0,6}(\d{1,3})\s*/\s*100", text, re.IGNORECASE)
        if not prose:
            return None, f"judge reply had no score: {text[:500]}"
        verdict = {"score": int(prose.group(1)), "rationale": text}
        score = max(0.0, min(100.0, float(prose.group(1)))) / 100
    (OUT / "judge.json").write_text(json.dumps({"model": JUDGE_MODEL, "usage": reply.get("usage"), **verdict}, indent=2))
    return score, str(verdict.get("rationale", ""))[:2000]


def save(reward: dict[str, float], details: dict[str, str]) -> None:
    """Write results after every check, so a verifier that dies late still reports."""
    (OUT / "reward.json").write_text(json.dumps(reward, indent=2))
    (OUT / "details.json").write_text(json.dumps(details, indent=2))


def stop_leftovers(workspace: Path) -> None:
    """Stop servers and build tools the agent sessions left running.

    The sessions are over; anything still alive holds port 8080 or memory that the
    checks below need. Only processes started from the trial workspace are stopped.
    """
    for pattern in (str(workspace), "spring-boot:run", "react-scripts"):
        subprocess.run(["pkill", "-9", "-f", pattern], check=False)
    code, memory = sh("free -m | sed -n 2p", Path("/"), 10)
    print(f"[verify] memory after cleanup (MiB: total used free shared cache available): {memory.strip()}", flush=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    workspace = Path(state.get("workspace") or "/nonexistent")
    reward: dict[str, float] = {"reward": 0.0}
    details: dict[str, str] = {}
    save(reward, details)
    stop_leftovers(workspace)

    sessions = state.get("sessions") or {}
    reward["plugins_exactly_two"] = 1.0 if len(state.get("plugins") or []) == 2 else 0.0
    for evaluator in (sessions.get("impl") or {}).get("evaluators") or []:
        if evaluator.get("id") == "hook-transcript-check":
            reward["rosetta_hooks_fired"] = 1.0 if evaluator.get("pass") else 0.0
            details["rosetta_hooks_fired"] = str(evaluator.get("details"))
    final_e2e = (sessions.get("fix") or sessions.get("e2e") or {}).get("e2e_pass")
    if "e2e" in sessions:
        reward["e2e_session_pass"] = 1.0 if final_e2e else 0.0

    if workspace.is_dir():
        server = find_dir(workspace, "mvnw", "server")
        checks = (("build_tests_pass", lambda: check_build(server)),
                  ("api_health", lambda: check_health(server)),
                  ("ui_build", lambda: check_ui(workspace)))
    else:
        details["workspace"] = "no workspace: the implementation session did not finish"
        checks = tuple((name, lambda: (0.0, "no workspace")) for name in ("build_tests_pass", "api_health", "ui_build"))
    for name, check in checks:
        print(f"[verify] {name} ...", flush=True)
        try:
            reward[name], details[name] = check()
        except Exception as exc:  # a broken check scores 0 and the others still run
            reward[name], details[name] = 0.0, f"check raised {type(exc).__name__}: {exc}"
        save(reward, details)

    judge_score = None
    if workspace.is_dir():
        print("[verify] judge ...", flush=True)
        try:
            judge_score, details["judge"] = judge(workspace, state, {**reward})
        except Exception as exc:
            details["judge"] = f"judge raised {type(exc).__name__}: {exc}"
    if judge_score is not None:
        reward["judge_score"] = judge_score
    gates_pass = reward["build_tests_pass"] == 1.0 and reward["api_health"] == 1.0
    reward["reward"] = (judge_score or 0.0) if gates_pass else 0.0

    save(reward, details)
    print(json.dumps({"reward": reward, "details": details}, indent=2))


if __name__ == "__main__":
    main()
