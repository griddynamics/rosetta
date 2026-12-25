"""Regression checks for validate-prompts.yml: what runs after the prompt auditor.

The auditor reads pull request content, so whatever it can write is untrusted. These
tests run the workflow's own `run` blocks in a scratch workspace and check that the
later steps, which hold credentials, neither execute nor follow anything left there.

The real reap_agent_processes.sh is never run: it kills every `codex exec` process on
the machine. A stub stands in for it.
"""

import os
import re
import shutil
import stat
import subprocess
import tempfile
from collections.abc import Iterator
from pathlib import Path

import pytest
import yaml

from test_triage_policy import matches

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = REPOSITORY_ROOT / ".github" / "scripts"
WORKFLOW = REPOSITORY_ROOT / ".github" / "workflows" / "validate-prompts.yml"

JOB = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["validate"]
STEPS = JOB["steps"]

COPY = "Copy post-agent scripts out of the workspace"
CLEANUP = "Remove agent-writable checkout and reports"
REAP = "Reap leftover agent processes"
SCRUB = "Scrub credentials from execution trace"
AGENT_IDS = ("run-validation", "run-validation-codex")
REPORTS = ("full-report.md", "pr-comment.md", "all-results.json")
DUMMY_VALUE = "dummy-trace-value"


def index(name: str) -> int:
    names = [step.get("name") for step in STEPS]
    assert name in names, f"validate-prompts.yml has no step named {name!r}"
    return names.index(name)


def agent_indexes() -> list[int]:
    found = [i for i, step in enumerate(STEPS) if step.get("id") in AGENT_IDS]
    assert len(found) == len(AGENT_IDS), "agent steps not found"
    return found


class Sandbox:
    """A workspace and a runner.temp side by side, outside /tmp and $TMPDIR."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.workspace = root / "workspace"
        self.runner_temp = root / "_temp"
        self.sessions = self.runner_temp / "sessions"
        self.marker = root / "planted-ran"
        self.scripts = self.workspace / ".github" / "scripts"
        self.reports = self.workspace / ".tmp"
        for folder in (self.scripts, self.reports, self.sessions):
            folder.mkdir(parents=True)
        shutil.copy(SCRIPTS / "scrub_trace.py", self.scripts)
        reaper = self.scripts / "reap_agent_processes.sh"
        reaper.write_text("#!/usr/bin/env bash\necho stub-reaper\n", encoding="utf-8")
        reaper.chmod(0o755)

    def run(self, name: str, **overrides: str) -> subprocess.CompletedProcess:
        step = STEPS[index(name)]

        def expand(text: str) -> str:
            return text.replace("${{ runner.temp }}", str(self.runner_temp)).replace(
                "${{ steps.codex.outputs.sessions-dir }}", str(self.sessions)
            )

        env = {
            "PATH": os.environ["PATH"],
            "HOME": str(self.root / "home"),
            "GITHUB_WORKSPACE": str(self.workspace),
            "TMPDIR": "/nonexistent-tmp",
        }
        for source in (JOB["env"], step.get("env", {})):
            env.update(
                {
                    key: expand(str(value))
                    for key, value in source.items()
                    if not re.search(r"\$\{\{(?! runner\.temp )", str(value))
                }
            )
        env.update(overrides)
        return subprocess.run(
            ["bash", "-e", "-c", expand(step["run"])],
            cwd=self.workspace,
            env=env,
            capture_output=True,
            text=True,
        )

    def run_copy_if_present(self) -> None:
        if any(step.get("name") == COPY for step in STEPS):
            result = self.run(COPY)
            assert result.returncode == 0, result.stdout + result.stderr

    def run_reap_and_scrub(self) -> str:
        trace = self.sessions / "trace.jsonl"
        trace.write_text(f'{{"output": "{DUMMY_VALUE}"}}\n', encoding="utf-8")
        for name in (REAP, SCRUB):
            result = self.run(name, SCRUB_VALUES=DUMMY_VALUE)
            assert result.returncode == 0, result.stdout + result.stderr
        return trace.read_text(encoding="utf-8")


def make_writable(root: Path) -> None:
    for folder, _dirs, _files in os.walk(root):
        os.chmod(folder, os.stat(folder).st_mode | stat.S_IRWXU)


@pytest.fixture
def sandbox() -> Iterator[Sandbox]:
    # Inside the repository: the copy step refuses a runner.temp under /tmp or $TMPDIR.
    root = Path(tempfile.mkdtemp(prefix=".isolation-test-", dir=REPOSITORY_ROOT))
    try:
        yield Sandbox(root)
    finally:
        make_writable(root)
        shutil.rmtree(root)


def test_no_step_after_the_agent_runs_workspace_code() -> None:
    for step in STEPS[agent_indexes()[-1] + 1 :]:
        assert ".github/" not in step.get("run", ""), step["name"]
        assert not step.get("uses", "").startswith("./"), step["name"]


def test_changed_workspace_scripts_are_not_executed(sandbox: Sandbox) -> None:
    sandbox.run_copy_if_present()
    (sandbox.scripts / "scrub_trace.py").write_text(
        f"open({str(sandbox.marker)!r}, 'a').write('scrub')\n", encoding="utf-8"
    )
    (sandbox.scripts / "reap_agent_processes.sh").write_text(
        f"#!/usr/bin/env bash\necho reap >> '{sandbox.marker}'\n", encoding="utf-8"
    )

    trace = sandbox.run_reap_and_scrub()

    assert not sandbox.marker.exists(), sandbox.marker.read_text(encoding="utf-8")
    assert DUMMY_VALUE not in trace


def test_modules_dropped_beside_the_scripts_are_not_imported(sandbox: Sandbox) -> None:
    sandbox.run_copy_if_present()
    for module in ("json", "re"):
        (sandbox.scripts / f"{module}.py").write_text(
            f"open({str(sandbox.marker)!r}, 'a').write('{module}')\n", encoding="utf-8"
        )

    trace = sandbox.run_reap_and_scrub()

    assert not sandbox.marker.exists(), sandbox.marker.read_text(encoding="utf-8")
    assert DUMMY_VALUE not in trace


def test_scripts_are_copied_before_the_agent_runs() -> None:
    assert index(COPY) < agent_indexes()[0]
    assert "if" not in STEPS[index(COPY)]


@pytest.mark.parametrize("covering", ["tmpdir", "tmpdir-with-slash", "workspace"])
def test_copy_step_refuses_a_folder_the_agent_can_write(
    sandbox: Sandbox, covering: str
) -> None:
    overrides = {
        "tmpdir": {"TMPDIR": str(sandbox.root)},
        "tmpdir-with-slash": {"TMPDIR": f"{sandbox.root}/"},
        "workspace": {"GITHUB_WORKSPACE": str(sandbox.root)},
    }[covering]

    result = sandbox.run(COPY, **overrides)

    assert result.returncode != 0
    assert "::error::" in result.stdout
    assert not (sandbox.runner_temp / "post-agent-scripts").exists()


@pytest.mark.parametrize("name", ["Checkout repository", "Checkout PR content"])
def test_checkouts_do_not_persist_credentials(name: str) -> None:
    assert STEPS[index(name)]["with"].get("persist-credentials") is False


def test_cleanup_runs_right_after_the_agent_processes_are_reaped() -> None:
    assert index(CLEANUP) == index(REAP) + 1
    assert STEPS[index(CLEANUP)]["if"] == "always()"


@pytest.mark.parametrize("kind", ["normal", "read-only", "linked", "absent"])
def test_cleanup_removes_the_pr_checkout_and_reports(
    sandbox: Sandbox, kind: str
) -> None:
    target = sandbox.root / "target"
    (target / ".git").mkdir(parents=True)
    (target / ".git" / "config").write_text("keep", encoding="utf-8")
    victim = sandbox.root / "victim"
    victim.write_text("keep", encoding="utf-8")
    pr = sandbox.workspace / "pr"
    if kind in ("normal", "read-only"):
        (pr / ".git").mkdir(parents=True)
        (pr / ".git" / "config").write_text("agent", encoding="utf-8")
    if kind == "linked":
        pr.symlink_to(target)
    for report in REPORTS:
        (sandbox.reports / report).symlink_to(victim)
    if kind == "read-only":
        for folder in (pr / ".git", pr, sandbox.reports, sandbox.workspace):
            folder.chmod(0o555)

    result = sandbox.run(CLEANUP)

    assert result.returncode == 0, result.stdout + result.stderr
    assert not os.path.lexists(pr)
    assert (target / ".git" / "config").read_text(encoding="utf-8") == "keep"
    assert victim.read_text(encoding="utf-8") == "keep"
    for report in REPORTS:
        assert not os.path.lexists(sandbox.reports / report), report


def test_cleanup_keeps_the_results_the_agent_wrote(sandbox: Sandbox) -> None:
    results = sandbox.reports / "all-results.json"
    results.write_text("[]", encoding="utf-8")

    result = sandbox.run(CLEANUP)

    assert result.returncode == 0, result.stdout + result.stderr
    assert results.read_text(encoding="utf-8") == "[]"


def test_cleanup_does_not_follow_a_linked_reports_folder(sandbox: Sandbox) -> None:
    target = sandbox.root / "target"
    target.mkdir()
    for report in REPORTS:
        (target / report).write_text("keep", encoding="utf-8")
    sandbox.reports.rmdir()
    sandbox.reports.symlink_to(target)

    result = sandbox.run(CLEANUP)

    assert result.returncode == 0, result.stdout + result.stderr
    assert sandbox.reports.is_dir() and not sandbox.reports.is_symlink()
    for report in REPORTS:
        assert (target / report).read_text(encoding="utf-8") == "keep", report


def claude_rules(flag: str) -> list[str]:
    args = STEPS[index("Validate prompts")]["with"]["claude_args"]
    value = re.search(rf'{flag}\s+"([^"]*)"', args)
    assert value, f"no {flag} in claude_args"
    # `Bash(x:*)` means the prefix `x`.
    return [r.replace(":*)", "*)") for r in value.group(1).split(",")]


def permitted(command: str) -> bool:
    def hit(flag: str) -> bool:
        return any(
            matches(rule, command)
            for rule in claude_rules(flag)
            if rule.startswith("Bash(")
        )

    return hit("--allowedTools") and not hit("--disallowedTools")


@pytest.mark.parametrize(
    "command",
    [
        "git diff --output=x HEAD",
        "git diff HEAD --output x",
        "git log -1 --output=x",
        "git show --output=x HEAD",
    ],
)
def test_claude_git_output_files_are_denied(command: str) -> None:
    assert not permitted(command)


@pytest.mark.parametrize(
    "command",
    ["git diff --stat base/main", "git show HEAD:instructions/r3/core/rules/a.md"],
)
def test_claude_git_reads_stay_allowed(command: str) -> None:
    assert permitted(command)
