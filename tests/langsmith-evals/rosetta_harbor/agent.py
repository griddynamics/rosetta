"""Harbor agent that runs the Rosetta coding flow through Curiocity.

Harbor's own `claude-code` and `codex` agents run one headless prompt. Rosetta's
`/coding-flow` stops at approval gates and asks questions, so something must answer
the agent mid-run. Curiocity already does that over a real PTY. This agent runs
Curiocity inside the trial sandbox, once per session:

  impl  fresh session: Rosetta + LangSmith tracing installed, `/coding-flow <feature>`,
        Curiocity answers the agent's questions            (flow steps 1-7)
  e2e   NEW session: end-to-end API and UI tests            (flow step 8)
  fix   NEW session, only when e2e failed: fix the issues   (flow step 9)

The token counts Harbor records for the trial (and that `--plugin langsmith` shows on
the experiment) are the agent tokens of `impl` + `fix`, which is how the Rosetta team
measures a run. Every step's own numbers are kept in the agent metadata.

Agent kwargs (`--ak key=value` or `agents[].kwargs` in the job config):
  harness              claude-code (default) or codex
  effort               reasoning effort for the agent CLI
  session_timeout_sec  wall-clock cap per session (default 2400)
  skip_e2e             true to stop after `impl`
"""
from __future__ import annotations

import asyncio
import json
import os
import shlex
from pathlib import Path
from typing import Any

from harbor.agents.base import BaseAgent
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

from rosetta_harbor.steps import StepPublisher

REMOTE_ROOT = "$HOME/rosetta-eval"
DRIVER = Path(__file__).with_name("sandbox_driver.py")
HARNESSES = ("claude-code", "codex")
# Used when the job names no model: the cheap tier the Curiocity e2e suite defaults to.
DEFAULT_MODELS = {"claude-code": "claude-sonnet-5-5", "codex": "gpt-6-luna"}
DEFAULT_EFFORTS = {"claude-code": "low", "codex": "medium"}


class CuriocityAgent(BaseAgent):
    def __init__(
        self,
        *args: Any,
        harness: str = "claude-code",
        effort: str | None = None,
        session_timeout_sec: int | str = 2400,
        skip_e2e: bool | str = False,
        **kwargs: Any,
    ) -> None:
        if harness not in HARNESSES:
            raise ValueError(f"harness must be one of {HARNESSES}, got {harness!r}")
        self._harness = harness
        self._effort = effort or DEFAULT_EFFORTS[harness]
        self._session_timeout_sec = int(session_timeout_sec)
        self._skip_e2e = str(skip_e2e).lower() in ("1", "true", "yes")
        super().__init__(*args, **kwargs)

    @staticmethod
    def name() -> str:
        return "rosetta-curiocity"

    def version(self) -> str | None:
        return "1"

    # -- helpers ---------------------------------------------------------------

    def _agent_model(self) -> str:
        """Provider model id for the agent CLI (`anthropic/claude-x` -> `claude-x`)."""
        if self.model_name:
            return self.model_name.split("/", 1)[-1].split(":", 1)[-1]
        return DEFAULT_MODELS[self._harness]

    def _driver_env(self) -> dict[str, str]:
        key = os.environ.get("ROSETTA_EVAL_KEY")
        if not key:
            raise RuntimeError("ROSETTA_EVAL_KEY is not set (run setup_workspace.py, then load .env)")
        env = {
            "ROSETTA_HARNESS": self._harness,
            "ROSETTA_AGENT_MODEL": self._agent_model(),
            "ROSETTA_AGENT_EFFORT": self._effort,
            "ROSETTA_SESSION_TIMEOUT_SEC": str(self._session_timeout_sec),
            "ROSETTA_TRIAL_NAME": self.logs_dir.parent.name,
            "ROSETTA_JOB_NAME": self.logs_dir.parent.parent.name,
            # One workspace-scoped LangSmith key: LLM Gateway auth for the agent CLI
            # (Claude Code reads ANTHROPIC_API_KEY, Codex reads ROSETTA_EVAL_KEY through
            # its provider `env_key`) and trace writes for both tracing plugins.
            "ROSETTA_EVAL_KEY": key,
            "ANTHROPIC_API_KEY": key,
            "CC_LANGSMITH_API_KEY": key,
            "LANGSMITH_CODEX_API_KEY": key,
            "LANGSMITH_AGENT_ID": os.environ.get("ROSETTA_AGENT_ID", "rosetta"),
        }
        for name in ("ROSETTA_GATEWAY_URL", "ROSETTA_MODEL_CONFIG_PREFIX", "ROSETTA_REPO_URL",
                     "ROSETTA_REF", "ROSETTA_TRACE_PROJECT", "ROSETTA_MOUNT_PATH", "ROSETTA_HARNESS_MODEL",
                     "LANGSMITH_ENDPOINT"):
            if os.environ.get(name):
                env[name] = os.environ[name]
        return env

    async def _driver(self, environment: BaseEnvironment, *argv: str, timeout_sec: int) -> str:
        command = f"python3 -u {REMOTE_ROOT}/sandbox_driver.py " + " ".join(shlex.quote(a) for a in argv)
        log = f"{self.environment_logs_dir.as_posix()}/driver-{'-'.join(argv)}.log"
        result = await environment.exec(
            command=f"set -o pipefail; {command} 2>&1 | tee {shlex.quote(log)}",
            env=self._driver_env(), timeout_sec=timeout_sec,
        )
        if result.return_code != 0:
            raise RuntimeError(f"sandbox_driver {' '.join(argv)} failed ({result.return_code})")
        return result.stdout or ""

    async def _read_state(self, environment: BaseEnvironment) -> dict[str, Any]:
        local = self.logs_dir / "rosetta-state.json"
        await environment.exec(command=f"cp {REMOTE_ROOT}/state.json /tmp/rosetta-state.json")
        await environment.download_file("/tmp/rosetta-state.json", local)
        return json.loads(local.read_text())

    @staticmethod
    def _populate(context: AgentContext, state: dict[str, Any]) -> None:
        sessions = state.get("sessions") or {}
        measured = [sessions[s] for s in ("impl", "fix") if s in sessions]
        agents = [(s.get("tokens") or {}).get("agent") or {} for s in measured]
        total = lambda key: sum(int(a.get(key) or 0) for a in agents)  # noqa: E731
        # Harbor convention: n_input_tokens includes cache tokens.
        context.n_input_tokens = total("input") + total("cacheRead") + total("cacheWrite")
        context.n_cache_tokens = total("cacheRead")
        # Curiocity reports reasoning tokens apart from output tokens; Harbor has one field.
        context.n_output_tokens = total("output") + total("reasoning")
        lines = [f"{state.get('harness')} on Rosetta {state.get('rosetta_ref')} ({str(state.get('rosetta_commit'))[:8]})"]
        for step, s in sessions.items():
            tokens = ((s.get("tokens") or {}).get("agent") or {}).get("total")
            result = {True: ", e2e PASS", False: ", e2e FAIL"}.get(s.get("e2e_pass"), "")
            lines.append(f"{step}: {s.get('status')}, {s.get('turns')} turns, "
                         f"{s.get('questions_answered')} questions answered, {tokens or 0:,} agent tokens{result}")
        if state.get("trace_project"):
            lines.append(f"session traces: project {state['trace_project']}, "
                         f"metadata harbor_trial = {state.get('trial_name')}")
        context.metadata = {
            # Shown as the run's `agent_output` on the LangSmith experiment.
            "answer_written": "\n".join(lines),
            "harness": state.get("harness"),
            "rosetta_ref": state.get("rosetta_ref"),
            "rosetta_commit": state.get("rosetta_commit"),
            "rosetta_mounted": state.get("rosetta_mounted"),
            "plugins": state.get("plugins"),
            "measured_steps": ["impl", "fix"],
            "trace_project": state.get("trace_project"),
            "trace_filter": {"harbor_trial": state.get("trial_name"), "harbor_job": state.get("job_name")},
            "steps": {
                step: {k: s.get(k) for k in ("status", "turns", "questions_answered", "agent_model",
                                             "tokens", "wall_ms", "e2e_pass")}
                for step, s in sessions.items()
            },
        }

    # -- Harbor interface --------------------------------------------------------

    async def setup(self, environment: BaseEnvironment) -> None:
        task_dir = Path(environment.environment_dir).parent
        assets = task_dir / "curiocity"
        self._assets, self._task = assets, task_dir.name
        await environment.exec(command=f"mkdir -p {REMOTE_ROOT}/assets")
        home = (await environment.exec(command="printf %s \"$HOME\"")).stdout.strip() or "/root"
        root = f"{home}/rosetta-eval"
        await environment.upload_file(DRIVER, f"{root}/sandbox_driver.py")
        for asset in sorted(assets.iterdir()):
            if asset.is_file():
                await environment.upload_file(asset, f"{root}/assets/{asset.name}")
        self._remote_root = root

    async def run(self, instruction: str, environment: BaseEnvironment, context: AgentContext) -> None:
        local_instruction = self.logs_dir / "instruction.md"
        local_instruction.write_text(instruction)
        await environment.upload_file(local_instruction, f"{self._remote_root}/assets/instruction.md")

        session_budget = self._session_timeout_sec + 600
        await self._driver(environment, "prepare", timeout_sec=1200)
        agent_id = os.environ.get("ROSETTA_AGENT_ID", "rosetta")
        steps = StepPublisher(
            task=self._task, harness=self._harness,
            trial=self.logs_dir.parent.name, job=self.logs_dir.parent.parent.name,
            trace_project=os.environ.get("ROSETTA_TRACE_PROJECT") or f"{agent_id}-production",
            log_file=self.logs_dir / "steps-publisher.log",
            prompts={
                step: (self._assets / f"{step}.prompt.md").read_text().replace("{instruction}", instruction)
                for step in (("impl",) if self._skip_e2e else ("impl", "e2e", "fix"))
                if (self._assets / f"{step}.prompt.md").exists()
            },
        )

        async def session(step: str) -> dict[str, Any]:
            """Run one Curiocity session and publish it as a row of the per-step experiment."""
            row = await asyncio.to_thread(steps.start, step)
            state: dict[str, Any] = {}
            error: str | None = None
            try:
                await self._driver(environment, "session", step, timeout_sec=session_budget)
            except BaseException as exc:
                error = f"{type(exc).__name__}: {exc}"
                raise
            finally:
                try:
                    state = await self._read_state(environment)
                    self._populate(context, state)
                finally:
                    await asyncio.to_thread(steps.finish, row, (state.get("sessions") or {}).get(step), error)
            return state

        try:
            await session("impl")
            if not self._skip_e2e:
                state = await session("e2e")
                if (state["sessions"].get("e2e") or {}).get("e2e_pass") is not True:
                    await session("fix")
        finally:
            self._populate(context, await self._read_state(environment))
            # Curiocity's own records (trial.json, trajectory, transcript views) go to the
            # agent log dir, which Harbor collects with the trial.
            await environment.exec(
                command=f"cp -R {REMOTE_ROOT}/results {shlex.quote(self.environment_logs_dir.as_posix())}/curiocity-results 2>/dev/null || true"
            )
