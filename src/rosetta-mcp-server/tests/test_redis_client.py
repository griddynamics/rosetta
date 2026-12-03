"""Redis client wiring: ROSETTA_REDIS_* timeouts reach the client, and it closes on shutdown (#349).

No network: redis.asyncio clients connect lazily, so building one only parses the URL.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from redis.asyncio.connection import Connection, SSLConnection

import rosetta_mcp.server as server_module


def _config(redis_url: str | None, socket_timeout: int = 7, connect_timeout: int = 3, health: int = 45) -> SimpleNamespace:
    return SimpleNamespace(
        redis_url=redis_url,
        redis_socket_timeout=socket_timeout,
        redis_socket_connect_timeout=connect_timeout,
        redis_health_check_interval=health,
    )


def _build_store(redis_url: str | None, **kwargs: int):
    with patch.object(server_module, "_CONFIG", _config(redis_url, **kwargs)):
        return server_module._build_redis_store()


def _connection_kwargs(store) -> dict:
    return server_module._get_raw_redis_client(store).connection_pool.connection_kwargs


def test_no_redis_url_returns_none():
    assert _build_store(None) is None


def test_configured_timeouts_reach_client():
    kwargs = _connection_kwargs(_build_store("redis://cache:6380/2"))

    assert kwargs["socket_timeout"] == 7
    assert kwargs["socket_connect_timeout"] == 3
    assert kwargs["health_check_interval"] == 45


def test_url_host_port_db_and_credentials_kept_as_written():
    # The store's own builder did not percent-decode credentials; deployments rely on that.
    kwargs = _connection_kwargs(_build_store("redis://us%2Fer:p%40ss@cache:6380/2"))

    assert kwargs["host"] == "cache"
    assert kwargs["port"] == 6380
    assert kwargs["db"] == 2
    assert kwargs["username"] == "us%2Fer"
    assert kwargs["password"] == "p%40ss"


def test_password_only_url():
    kwargs = _connection_kwargs(_build_store("rediss://:raw%41pw@cache:6380/0"))

    assert kwargs["password"] == "raw%41pw"
    assert kwargs.get("username") is None


def test_no_credentials_in_url():
    kwargs = _connection_kwargs(_build_store("redis://cache:6379/0"))

    assert kwargs.get("username") is None
    assert kwargs.get("password") is None


def test_decode_responses_url_param_dropped_with_warning():
    with patch.object(server_module, "_logger") as logger:
        store = _build_store("redis://cache:6379/0?decode_responses=False")

    assert _connection_kwargs(store)["decode_responses"] is True
    logger.warning.assert_called_once()
    assert "decode_responses" in logger.warning.call_args.args[1]


def test_url_query_params_override_env_defaults():
    kwargs = _connection_kwargs(
        _build_store("redis://cache:6379/0?socket_timeout=99&socket_connect_timeout=77&health_check_interval=11")
    )

    assert kwargs["socket_timeout"] == 99
    assert kwargs["socket_connect_timeout"] == 77
    assert kwargs["health_check_interval"] == 11


def test_partial_url_override_keeps_other_env_values():
    kwargs = _connection_kwargs(_build_store("redis://cache:6379/0?socket_timeout=99"))

    assert kwargs["socket_timeout"] == 99
    assert kwargs["socket_connect_timeout"] == 3
    assert kwargs["health_check_interval"] == 45


def test_unknown_url_params_dropped_with_warning_and_client_connects():
    with patch.object(server_module, "_logger") as logger:
        store = _build_store("redis://user:secret@cache:6379/0?foo=bar&socket_timeout=99&zed=1")
    pool = server_module._get_raw_redis_client(store).connection_pool

    assert store._client_provided_by_user is True  # not the no-timeout fallback
    assert "foo" not in pool.connection_kwargs and "zed" not in pool.connection_kwargs
    assert pool.connection_kwargs["socket_timeout"] == 99  # known param still wins
    pool.make_connection()  # unknown params would raise TypeError here; no network is opened
    logger.warning.assert_called_once()
    message = logger.warning.call_args.args[0] % logger.warning.call_args.args[1:]
    assert "foo, zed" in message
    assert "secret" not in message and "cache" not in message


def test_known_ssl_url_param_kept_for_rediss():
    with patch.object(server_module, "_logger") as logger:
        store = _build_store("rediss://cache:6380/0?ssl_cert_reqs=none&ssl_check_hostname=false")
    kwargs = _connection_kwargs(store)

    assert kwargs["ssl_cert_reqs"] == "none"
    assert kwargs["ssl_check_hostname"] is False
    logger.warning.assert_not_called()


def test_ssl_param_unknown_for_plain_redis_is_dropped():
    with patch.object(server_module, "_logger") as logger:
        kwargs = _connection_kwargs(_build_store("redis://cache:6379/0?ssl_cert_reqs=none"))

    assert "ssl_cert_reqs" not in kwargs
    logger.warning.assert_called_once()


def test_rediss_keeps_tls():
    pool = server_module._get_raw_redis_client(_build_store("rediss://cache:6380/0")).connection_pool

    assert pool.connection_class is SSLConnection
    assert pool.connection_kwargs["socket_timeout"] == 7


def test_redis_scheme_has_no_tls():
    pool = server_module._get_raw_redis_client(_build_store("redis://cache:6379/0")).connection_pool

    assert pool.connection_class is Connection


def test_store_does_not_own_client():
    store = _build_store("redis://cache:6379/0")

    # RedisStore(client=...) leaves the client's lifecycle to us; _lifespan closes it.
    assert store._client_provided_by_user is True


def test_invalid_url_falls_back_to_store_built_client():
    store = _build_store("redis://cache:6379/0?socket_timeout=abc")

    assert store is not None
    assert store._client_provided_by_user is False


# ── shutdown ─────────────────────────────────────────────────────────────────


def _fake_store() -> tuple[MagicMock, MagicMock]:
    client = MagicMock()
    client.aclose = AsyncMock()
    return MagicMock(_client=client), client


@pytest.mark.asyncio
async def test_lifespan_closes_client_on_shutdown():
    store, client = _fake_store()
    migrations = MagicMock()
    migrations.return_value.run = AsyncMock()

    with (
        patch.object(server_module, "_REDIS_STORE", store),
        patch("rosetta_mcp.migrations.RosettaMigrations", migrations),
    ):
        async with server_module._lifespan(None):
            migrations.return_value.run.assert_awaited_once()
            client.aclose.assert_not_awaited()

    client.aclose.assert_awaited_once()


@pytest.mark.asyncio
async def test_lifespan_closes_client_when_migrations_fail():
    store, client = _fake_store()
    migrations = MagicMock()
    migrations.return_value.run = AsyncMock(side_effect=RuntimeError("migration failed"))

    with (
        patch.object(server_module, "_REDIS_STORE", store),
        patch("rosetta_mcp.migrations.RosettaMigrations", migrations),
        pytest.raises(RuntimeError, match="migration failed"),
    ):
        async with server_module._lifespan(None):
            pass

    client.aclose.assert_awaited_once()


@pytest.mark.asyncio
async def test_close_error_is_logged_not_raised():
    store, client = _fake_store()
    client.aclose.side_effect = ConnectionError("gone")
    migrations = MagicMock()
    migrations.return_value.run = AsyncMock()

    with (
        patch.object(server_module, "_REDIS_STORE", store),
        patch("rosetta_mcp.migrations.RosettaMigrations", migrations),
        patch.object(server_module, "_logger") as logger,
    ):
        async with server_module._lifespan(None):
            pass

    client.aclose.assert_awaited_once()
    logger.warning.assert_called_once()


@pytest.mark.asyncio
async def test_lifespan_without_redis_is_noop():
    with patch.object(server_module, "_REDIS_STORE", None):
        async with server_module._lifespan(None):
            pass


@pytest.mark.asyncio
async def test_real_client_closes_and_pool_disconnects():
    store = _build_store("redis://cache:6379/0")
    client = server_module._get_raw_redis_client(store)

    with (
        patch.object(server_module, "_REDIS_STORE", store),
        patch.object(client.connection_pool, "disconnect", AsyncMock()) as disconnect,
    ):
        await server_module._close_redis_client()

    disconnect.assert_awaited_once()
