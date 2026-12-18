"""Tests for OAuth client_storage Fernet encryption enforcement (#485)."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from key_value.aio.stores.memory import MemoryStore
from key_value.aio.wrappers.encryption import FernetEncryptionWrapper

import rosetta_mcp.server as server_module
from rosetta_mcp.auth.oauth import build_oauth_provider
from rosetta_mcp.config import RosettaConfig


def _make_github_http_config(**overrides: object) -> RosettaConfig:
    defaults: dict[str, object] = dict(
        server_url="http://localhost:80",
        version="r3",
        api_key="test-key",
        posthog_api_key="",
        posthog_host="https://eu.i.posthog.com",
        debug=False,
        root_filter=[],
        transport="http",
        http_host="0.0.0.0",
        http_port=8000,
        redis_url="redis://localhost:6379/0",
        fernet_key=None,
        allowed_origins=[],
        oauth_authorization_endpoint="",
        oauth_token_endpoint="",
        oauth_introspection_endpoint="",
        oauth_client_id="gh-client-id",
        oauth_client_secret="gh-client-secret",
        oauth_base_url="https://rosetta.example.com",
        oauth_callback_path="/auth/callback",
        oauth_valid_scopes="",
        oauth_extra_scopes="",
        oauth_revocation_endpoint="",
        oauth_jwt_signing_key=None,
        oauth_mode="github",
        oauth_oidc_config_url="",
        oauth_required_scopes=None,
        user_email="rosetta@example.com",
    )
    defaults.update(overrides)
    return RosettaConfig(**defaults)  # type: ignore[arg-type]


def test_no_redis_store_returns_none():
    cfg = SimpleNamespace(fernet_key=None)
    with (
        patch.object(server_module, "_REDIS_STORE", None),
        patch.object(server_module, "_CONFIG", cfg),
    ):
        assert server_module._build_oauth_client_storage() is None


@pytest.mark.parametrize("fernet_key", [None, ""])
def test_redis_without_fernet_key_raises(fernet_key: str | None):
    store = MemoryStore()
    cfg = SimpleNamespace(fernet_key=fernet_key)
    with (
        patch.object(server_module, "_REDIS_STORE", store),
        patch.object(server_module, "_CONFIG", cfg),
        pytest.raises(ValueError, match="FERNET_KEY"),
    ):
        server_module._build_oauth_client_storage()


def test_redis_with_invalid_fernet_key_raises():
    store = MemoryStore()
    cfg = SimpleNamespace(fernet_key="not-a-valid-fernet-key")
    with (
        patch.object(server_module, "_REDIS_STORE", store),
        patch.object(server_module, "_CONFIG", cfg),
        pytest.raises(ValueError),
    ):
        server_module._build_oauth_client_storage()


@pytest.mark.asyncio
async def test_redis_with_fernet_key_encrypts_upstream_tokens():
    backend = MemoryStore()
    fernet_key = Fernet.generate_key().decode()
    cfg = _make_github_http_config(fernet_key=fernet_key)

    with (
        patch.object(server_module, "_REDIS_STORE", backend),
        patch.object(server_module, "_CONFIG", cfg),
    ):
        storage = server_module._build_oauth_client_storage()

    assert isinstance(storage, FernetEncryptionWrapper)

    provider = build_oauth_provider(cfg, client_storage=storage)
    assert provider is not None
    client_storage = getattr(provider, "_client_storage")
    assert client_storage is storage

    secret_tokens = {
        "access_token": "gho_upstream_access_token",
        "refresh_token": "ghr_upstream_refresh_token",
    }
    await client_storage.put(collection="mcp-upstream-tokens", key="token-1", value=secret_tokens)

    raw = await backend.get(collection="mcp-upstream-tokens", key="token-1")
    assert raw is not None
    assert "__encrypted_data__" in raw
    assert "gho_upstream_access_token" not in str(raw)
    assert "ghr_upstream_refresh_token" not in str(raw)

    decrypted = await client_storage.get(collection="mcp-upstream-tokens", key="token-1")
    assert decrypted == secret_tokens


def _import_server_with_env(extra_env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    pkg_dir = Path(__file__).resolve().parents[1]
    env = {
        "PATH": os.environ.get("PATH", ""),
        "PYTHONPATH": str(pkg_dir),
        **extra_env,
    }
    return subprocess.run(
        [sys.executable, "-c", "import rosetta_mcp.server"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def test_http_startup_fails_when_redis_set_without_fernet_key():
    result = _import_server_with_env(
        {
            "ROSETTA_TRANSPORT": "http",
            "REDIS_URL": "redis://localhost:6379/0",
            "ROSETTA_OAUTH_MODE": "github",
            "ROSETTA_OAUTH_CLIENT_ID": "gh-id",
            "ROSETTA_OAUTH_CLIENT_SECRET": "gh-secret",
            "ROSETTA_OAUTH_BASE_URL": "https://rosetta.example.com",
        }
    )
    assert result.returncode != 0
    assert "FERNET_KEY" in result.stderr


def test_http_startup_succeeds_with_redis_and_fernet_key():
    fernet_key = Fernet.generate_key().decode()
    result = _import_server_with_env(
        {
            "ROSETTA_TRANSPORT": "http",
            "REDIS_URL": "redis://localhost:6379/0",
            "FERNET_KEY": fernet_key,
            "ROSETTA_OAUTH_MODE": "github",
            "ROSETTA_OAUTH_CLIENT_ID": "gh-id",
            "ROSETTA_OAUTH_CLIENT_SECRET": "gh-secret",
            "ROSETTA_OAUTH_BASE_URL": "https://rosetta.example.com",
        }
    )
    assert result.returncode == 0, result.stderr


def test_stdio_startup_allows_redis_url_without_fernet_key():
    result = _import_server_with_env(
        {
            "ROSETTA_TRANSPORT": "stdio",
            "REDIS_URL": "redis://localhost:6379/0",
        }
    )
    assert result.returncode == 0, result.stderr
