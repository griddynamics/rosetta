"""Per-session experiment rows in LangSmith.

Harbor's LangSmith plugin publishes one run per trial, so an experiment has one row per
task. A Rosetta trial is up to three agent sessions (impl, e2e, fix), and the question
"how did each session go" needs a row per session. This module publishes that second
experiment:

  dataset     one example per (task, step)
  experiment  one row per session: summary output, scores, and a copy of the session's
              trace nested under the row

The agent CLIs keep tracing to the coding agent's project. After a session ends, its
runs are read from that project and copied under the row, so the same trace is visible
in the tracing project and from the experiment. A copy is used because the tracing
plugins cannot do both at once: with their replica setting on, they rewrite run ids per
destination, parent id included, and the runs no longer attach to a row made here
(verified with the Claude Code plugin; the Codex plugin has no parent-run setting).

Runs on the host, inside the Harbor process. Every public function swallows its errors:
publishing a row must never fail a trial.
"""
from __future__ import annotations

import logging
import os
import re
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_NAMESPACE = uuid.UUID("6f1f6a3e-6c1e-4d0b-9a63-0d3f1c2b7a55")
# The tracing plugins upload after a turn ends; wait for the run count to stop growing.
_SETTLE_POLL_SEC = 8
_SETTLE_MAX_SEC = 120
_MAX_COPIED_RUNS = 5000


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _segment(start: datetime, run_id: uuid.UUID) -> str:
    return start.strftime("%Y%m%dT%H%M%S%fZ") + str(run_id)


@dataclass
class StepRow:
    step: str
    run_id: uuid.UUID
    start: datetime
    dotted_order: str
    copied_runs: int = 0


class StepPublisher:
    """Publishes the per-step experiment for one trial. Disabled when not configured."""

    def __init__(self, *, task: str, harness: str, trial: str, job: str, trace_project: str,
                 prompts: dict[str, str], log_file: Path | None = None) -> None:
        if log_file is not None and not logger.handlers:
            # Harbor does not show this logger; keep failures where the trial's logs are.
            handler = logging.FileHandler(log_file)
            handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
            logger.addHandler(handler)
        self.task, self.harness, self.trial, self.job = task, harness, trial, job
        # Prompt of every step this task can run, keyed by step name.
        self.prompts = prompts
        self._examples: dict[str, uuid.UUID] = {}
        self.trace_project = trace_project
        self.dataset_name = os.environ.get("ROSETTA_STEPS_DATASET", "")
        self.experiment_name = f"{job}-steps"
        self.enabled = bool(self.dataset_name and os.environ.get("LANGSMITH_API_KEY"))
        self._client: Any = None
        self._dataset_id: Any = None

    # -- setup -------------------------------------------------------------------

    def _connect(self) -> None:
        if self._client is not None:
            return
        from langsmith import Client

        self._client = Client()
        client = self._client
        dataset = None
        for attempt in range(5):  # two harness jobs may create the dataset at the same moment
            try:
                dataset = client.read_dataset(dataset_name=self.dataset_name)
                break
            except Exception:
                try:
                    dataset = client.create_dataset(
                        self.dataset_name,
                        description="Rosetta evals: one example per agent session (task, step).",
                    )
                    break
                except Exception:
                    time.sleep(2 + attempt)
        if dataset is None:
            raise RuntimeError(f"could not read or create dataset {self.dataset_name}")
        self._dataset_id = dataset.id
        # Examples first: an experiment shows only examples that were in the dataset
        # when the experiment was created.
        for step, prompt in self.prompts.items():
            self._examples[step] = self._ensure_example(step, prompt)
        try:
            client.create_project(
                self.experiment_name, reference_dataset_id=dataset.id,
                metadata={"harness": self.harness, "harbor_job": self.job},
            )
        except Exception:  # exists: another trial of the same job made it
            pass

    def _ensure_example(self, step: str, prompt: str) -> uuid.UUID:
        example_id = uuid.uuid5(_NAMESPACE, f"{self._dataset_id}/{self.task}/{step}")
        try:
            self._client.create_example(
                inputs={"task": self.task, "step": step, "prompt": prompt},
                dataset_id=self._dataset_id, example_id=example_id,
                metadata={"task": self.task, "step": step},
            )
        except Exception:  # already there
            pass
        return example_id

    # -- row lifecycle -------------------------------------------------------------

    def start(self, step: str) -> StepRow | None:
        """Create the row before the session starts."""
        if not self.enabled:
            return None
        try:
            self._connect()
            run_id, start = uuid.uuid4(), _now()
            self._client.create_run(
                id=run_id, trace_id=run_id, dotted_order=_segment(start, run_id),
                name=f"{self.task} / {step}", run_type="chain", start_time=start,
                inputs={"task": self.task, "step": step, "prompt": self.prompts.get(step, "")},
                project_name=self.experiment_name,
                reference_example_id=self._examples[step],
                extra={"metadata": {
                    "harness": self.harness, "rosetta_step": step,
                    "harbor_trial": self.trial, "harbor_job": self.job,
                }},
            )
            return StepRow(step=step, run_id=run_id, start=start, dotted_order=_segment(start, run_id))
        except Exception:
            logger.warning("steps: could not create the %s row", step, exc_info=True)
            return None

    def finish(self, row: StepRow | None, session: dict[str, Any] | None, error: str | None = None) -> None:
        """Copy the session's trace under the row, then close it and score it."""
        if row is None:
            return
        try:
            row.copied_runs = self._copy_trace(row)
        except Exception:
            logger.warning("steps: could not copy the %s trace", row.step, exc_info=True)
        try:
            session = session or {}
            tokens = ((session.get("tokens") or {}).get("agent") or {})
            outputs = {
                "status": session.get("status"),
                "turns": session.get("turns"),
                "questions_answered": session.get("questions_answered"),
                "agent_model": session.get("agent_model"),
                "agent_tokens": tokens,
                "e2e_pass": session.get("e2e_pass"),
                "evaluators": session.get("evaluators"),
                "qna": session.get("qna") or [],
                "diff": session.get("diff") or "",
                "trace": {"project": self.trace_project, "harbor_trial": self.trial,
                          "rosetta_step": row.step, "runs_copied": row.copied_runs},
            }
            self._client.update_run(row.run_id, outputs=outputs, end_time=_now(), error=error)
            scores: dict[str, float] = {
                "session_passed": 1.0 if session.get("status") == "passed" else 0.0,
                "turns": float(session.get("turns") or 0),
                "questions_answered": float(session.get("questions_answered") or 0),
                # Feedback scores are capped below 100,000, so tokens are in thousands.
                "agent_tokens_k": round(float(tokens.get("total") or 0) / 1000, 1),
            }
            if session.get("e2e_pass") is not None:
                scores["e2e_pass"] = 1.0 if session["e2e_pass"] else 0.0
            for evaluator in session.get("evaluators") or []:
                if evaluator.get("id"):
                    scores[str(evaluator["id"]).replace("-", "_")] = 1.0 if evaluator.get("pass") else 0.0
            for key, score in scores.items():
                try:
                    self._client.create_feedback(row.run_id, key=key, score=score)
                except Exception:
                    logger.warning("steps: could not record %s on the %s row", key, row.step, exc_info=True)
            self._client.flush()
        except Exception:
            logger.warning("steps: could not finish the %s row", row.step, exc_info=True)

    # -- trace copy ------------------------------------------------------------------

    def _session_runs(self, row: StepRow) -> list[Any]:
        # The trial name goes into a filter expression: keep only characters Harbor uses.
        trial = re.sub(r"[^A-Za-z0-9._-]", "", self.trial)
        trace_filter = f'and(eq(metadata_key, "harbor_trial"), eq(metadata_value, "{trial}"))'
        roots = [
            run for run in self._client.list_runs(
                project_name=self.trace_project, is_root=True, start_time=row.start, filter=trace_filter,
            )
            if ((run.extra or {}).get("metadata") or {}).get("rosetta_step") == row.step
            and ((run.extra or {}).get("metadata") or {}).get("harbor_job", self.job) == self.job
        ]
        runs: list[Any] = []
        for root in roots:
            runs.extend(self._client.list_runs(project_name=self.trace_project, trace_id=root.trace_id))
            if len(runs) > _MAX_COPIED_RUNS:
                break
        return runs[:_MAX_COPIED_RUNS]

    def _copy_trace(self, row: StepRow) -> int:
        deadline, previous, runs = time.monotonic() + _SETTLE_MAX_SEC, -1, []
        while time.monotonic() < deadline:
            runs = self._session_runs(row)
            if runs and len(runs) == previous:
                break
            previous = len(runs)
            time.sleep(_SETTLE_POLL_SEC)
        if not runs:
            return 0

        new_ids = {run.id: uuid.uuid4() for run in runs}
        orders: dict[Any, str] = {}
        by_id = {run.id: run for run in runs}

        def order(run: Any) -> str:
            if run.id not in orders:
                parent = by_id.get(run.parent_run_id)
                base = order(parent) if parent is not None else row.dotted_order
                orders[run.id] = f"{base}.{_segment(run.start_time.replace(tzinfo=timezone.utc), new_ids[run.id])}"
            return orders[run.id]

        for run in sorted(runs, key=lambda r: r.dotted_order or ""):
            extra = dict(run.extra or {})
            metadata = dict(extra.get("metadata") or {})
            metadata["copied_from_run"] = str(run.id)
            extra["metadata"] = metadata
            self._client.create_run(
                id=new_ids[run.id], trace_id=row.run_id,
                parent_run_id=new_ids.get(run.parent_run_id, row.run_id),
                dotted_order=order(run), name=run.name, run_type=run.run_type,
                inputs=run.inputs or {}, outputs=run.outputs, error=run.error,
                start_time=run.start_time, end_time=run.end_time or run.start_time,
                extra=extra, tags=run.tags, project_name=self.experiment_name,
            )
        return len(runs)
