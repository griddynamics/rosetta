"""Regression checks for package-publish workflow concurrency policies."""

from pathlib import Path

import yaml

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = REPOSITORY_ROOT / ".github" / "workflows"


def load_workflow(name: str) -> dict:
    return yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))


def test_package_publish_workflows_serialize_releases() -> None:
    expected_groups = {
        "publish-curiocity.yml": "publish-curiocity-main",
        "publish-rosettify.yml": "publish-rosettify-main",
        "publish-rosettify-plugins.yml": "publish-rosettify-plugins-main",
        "publish-rosettify-prompts.yml": "publish-rosettify-prompts-main",
    }

    for workflow_name, group in expected_groups.items():
        workflow = load_workflow(workflow_name)
        assert workflow["concurrency"] == {
            "group": group,
            "cancel-in-progress": False,
        }
