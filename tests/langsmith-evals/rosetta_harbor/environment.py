"""LangSmith sandbox environment that mounts the Rosetta repository at a Git ref.

Harbor's built-in `langsmith` environment boots a sandbox from a snapshot but has no
option for sandbox mounts. This subclass adds one public Git mount, so the snapshot
holds only the toolchain and "the Rosetta under test" is chosen per run by its ref.

Environment kwargs (job config `environment.kwargs`, or `--ek key=value`):
  git_mount_url   HTTPS URL of a public repository. No mount when unset.
  git_mount_ref   Branch or tag to mount. Default: main.
  git_mount_ref_type  "branch" or "tag". Default: branch.
  git_mount_path  Mount path, under /mnt/mounts. Default: /mnt/mounts/rosetta.
"""
from __future__ import annotations

from typing import Any

from harbor.environments.langsmith import LangSmithEnvironment
from langsmith.sandbox import git_mount, mount_config


class RosettaLangSmithEnvironment(LangSmithEnvironment):
    def __init__(
        self,
        *args: Any,
        git_mount_url: str | None = None,
        git_mount_ref: str = "main",
        git_mount_ref_type: str = "branch",
        git_mount_path: str = "/mnt/mounts/rosetta",
        **kwargs: Any,
    ) -> None:
        self._git_mount_url = git_mount_url
        self._git_mount_ref = git_mount_ref
        self._git_mount_ref_type = git_mount_ref_type
        self._git_mount_path = git_mount_path
        super().__init__(*args, **kwargs)

    def _mount_config(self) -> Any | None:
        if not self._git_mount_url:
            return None
        return mount_config(
            mounts=[
                git_mount(
                    id="rosetta",
                    mount_path=self._git_mount_path,
                    remote_url=self._git_mount_url,
                    ref={"type": self._git_mount_ref_type, "name": self._git_mount_ref},
                )
            ]
        )

    def _create_sandbox(self, snapshot_name: str | None) -> Any:
        # Same call as LangSmithEnvironment._create_sandbox (harbor 0.23.0), plus
        # mount_config. Re-check this method when the harbor pin changes.
        payload = self._create_sandbox_payload(snapshot_name)
        client = self._create_sandbox_client()
        try:
            return client.create_sandbox(
                snapshot_id=payload.get("snapshot_id"),
                snapshot_name=payload.get("snapshot_name"),
                name=payload["name"],
                timeout=self._startup_timeout_seconds,
                idle_ttl_seconds=payload["idle_ttl_seconds"],
                delete_after_stop_seconds=payload["delete_after_stop_seconds"],
                vcpus=payload.get("vcpus"),
                mem_bytes=payload.get("mem_bytes"),
                fs_capacity_bytes=payload.get("fs_capacity_bytes"),
                proxy_config=payload.get("proxy_config"),
                mount_config=self._mount_config(),
                headers=self._langsmith_client_headers(),
            )
        finally:
            client.close()
