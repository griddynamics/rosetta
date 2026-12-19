#!/usr/bin/env python3
"""Bootstrap the LangSmith workspace that the Rosetta evals run in.

Idempotent. Does two things, both through the `langsmith` CLI (so it works with
`langsmith auth login` or an admin LANGSMITH_API_KEY):

1. Creates a workspace-scoped API key for the eval sandboxes (LLM Gateway calls and
   trace writes) and appends it to the gitignored `.env` next to this file. The key
   is never printed.
2. Creates one model configuration per model the Rosetta plugins pin, plus a price
   entry for each. A configuration names the provider model and the workspace secret
   that authenticates it, so no provider key ever enters a sandbox. Agents call them
   through the workspace's LLM Gateway as `custom/<name>`.

Before running it, add the provider keys as workspace secrets (Settings > Secrets):
`ANTHROPIC_API_KEY` and `OPENAI_API_KEY`.

Usage:
  python setup_workspace.py            # create what is missing, then smoke-test
  python setup_workspace.py --check    # smoke-test only, change nothing
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENV_FILE = HERE / ".env"

GATEWAY_URL = os.environ.get("LANGSMITH_GATEWAY_URL", "https://gateway.smith.langchain.com")
# Where the model configurations send requests, and which workspace secrets hold the
# credentials. Default: the providers directly, with the secret names LangSmith uses for
# them. Set ROSETTA_UPSTREAM_GATEWAY_URL (and the secret name) in .env to forward to an
# OpenAI- and Anthropic-compatible gateway instead, with one secret for both.
def setting(name: str, default: str = "") -> str:
    """A setting from the environment, else from `.env`, else the default."""
    if name in os.environ:
        return os.environ[name]
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            key, _, value = line.partition("=")
            if key.strip() == name:
                return value.strip()
    return default


UPSTREAM_GATEWAY_URL = setting("ROSETTA_UPSTREAM_GATEWAY_URL")
UPSTREAM_GATEWAY_SECRET = setting("ROSETTA_UPSTREAM_SECRET_NAME", "LANGSMITH_API_KEY")
CONFIG_PREFIX = "rosetta-"

# Every model id pinned by plugins/rosetta-claude and plugins/rosetta-codex.
ANTHROPIC_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]
OPENAI_MODELS = ["gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna"]


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, _, value = line.partition("=")
                env[key.strip()] = value.strip()
    return env


def ls_api(path: str, method: str = "GET", body: dict | None = None) -> object:
    """Call the LangSmith REST API through the CLI (argv list, no shell)."""
    argv = ["langsmith", "api", path, "-X", method, "--format", "json"]
    workspace = os.environ.get("LANGSMITH_WORKSPACE_ID") or load_env().get("LANGSMITH_WORKSPACE_ID")
    if workspace:
        argv += ["--workspace", workspace]
    if body is not None:
        argv += ["--input", "-"]
    proc = subprocess.run(
        argv, input=json.dumps(body) if body is not None else None,
        capture_output=True, text=True, check=False,
    )
    if proc.returncode != 0:
        raise SystemExit(f"langsmith api {method} {path} failed: {proc.stderr.strip()[:400]}")
    return json.loads(proc.stdout) if proc.stdout.strip() else None


def secret_ref(name: str) -> dict:
    return {"lc": 1, "type": "secret", "id": [name]}


def anthropic_settings(model: str) -> dict:
    kwargs: dict = {"model": model, "anthropic_api_key": secret_ref("ANTHROPIC_API_KEY")}
    if UPSTREAM_GATEWAY_URL:
        kwargs.update(base_url=f"{UPSTREAM_GATEWAY_URL}/anthropic",
                      anthropic_api_key=secret_ref(UPSTREAM_GATEWAY_SECRET))
    return {"lc": 1, "type": "constructor",
            "id": ["langchain", "chat_models", "anthropic", "ChatAnthropic"], "kwargs": kwargs}


def openai_settings(model: str) -> dict:
    kwargs: dict = {"model": model, "use_responses_api": True,
                    "openai_api_key": secret_ref("OPENAI_API_KEY")}
    if UPSTREAM_GATEWAY_URL:
        # Gateway route: provider-prefixed model id, base URL without /v1.
        kwargs.update(model=f"openai/{model}", openai_api_base=UPSTREAM_GATEWAY_URL,
                      openai_api_key=secret_ref(UPSTREAM_GATEWAY_SECRET))
    return {"lc": 1, "type": "constructor",
            "id": ["langchain", "chat_models", "openai", "ChatOpenAI"], "kwargs": kwargs}


def desired_configs() -> dict[str, dict]:
    configs = {f"{CONFIG_PREFIX}{m}": anthropic_settings(m) for m in ANTHROPIC_MODELS}
    configs.update({f"{CONFIG_PREFIX}{m}": openai_settings(m) for m in OPENAI_MODELS})
    return configs


def ensure_eval_key() -> None:
    if load_env().get("ROSETTA_EVAL_KEY"):
        print("eval key: present in .env")
        return
    workspace = os.environ.get("LANGSMITH_WORKSPACE_ID")
    if not workspace:
        raise SystemExit("Set LANGSMITH_WORKSPACE_ID to create the eval key.")
    created = ls_api("api-key", "POST", {
        "description": "rosetta-evals (sandbox gateway + tracing)",
        "workspaces": [workspace], "default_workspace_id": workspace,
    })
    with ENV_FILE.open("a") as fh:
        fh.write(f"LANGSMITH_WORKSPACE_ID={workspace}\nROSETTA_EVAL_KEY={created['key']}\n")
    ENV_FILE.chmod(0o600)
    print("eval key: created and written to .env")


def ensure_configs() -> None:
    existing = {c.get("name"): c for c in ls_api("playground-settings") or []}
    for name, settings in desired_configs().items():
        body = {"name": name, "description": "Rosetta evals: model the agents call as custom/<name>",
                "settings": settings}
        if name in existing:
            if existing[name].get("settings") != settings:
                ls_api(f"playground-settings/{existing[name]['id']}", "PATCH", body)
                print(f"model config {name}: updated")
            else:
                print(f"model config {name}: ok")
        else:
            ls_api("playground-settings", "POST", body)
            print(f"model config {name}: created")


def price_entries() -> list[dict]:
    entries: list[dict] = []
    for offset in range(0, 5000, 100):
        page = ls_api(f"model-price-map?limit=100&offset={offset}")
        page = page if isinstance(page, list) else []
        entries += page
        if len(page) < 100:
            break
    return entries


def ensure_prices() -> None:
    """Give the `custom/rosetta-<model>` ids the price of the model they forward to.

    The coding-agent tracing plugins record the model id the agent called, which is the
    gateway configuration id. LangSmith has no price for it, so those traces would show
    tokens and no cost. Each workspace entry made here is a copy of a built-in LangSmith
    price entry for the underlying model, with a match pattern for the custom id.
    """
    entries = price_entries()
    mine = {e["name"] for e in entries if e.get("tenant_id")}
    for model in ANTHROPIC_MODELS + OPENAI_MODELS:
        builtin = [e for e in entries if e.get("name") == model and not e.get("tenant_id") and not e.get("provider")]
        if not builtin:
            print(f"price   no built-in price for {model}; its traces will show no cost")
            continue
        # One workspace entry per (start time, token threshold): the API rejects a second.
        distinct: dict[tuple, dict] = {}
        for source in builtin:
            distinct.setdefault((source.get("start_time"), source.get("prompt_tokens_above")), source)
        if len(distinct) < len(builtin):
            print(f"price   {model}: {len(builtin)} built-in entries, {len(distinct)} distinct; kept the first of each")
        for index, source in enumerate(distinct.values()):
            name = f"{CONFIG_PREFIX}{model}" + (f"-{index + 1}" if index else "")
            if name in mine:
                print(f"price   {name} exists")
                continue
            body = {
                "name": name,
                "match_pattern": "^custom/" + re.escape(f"{CONFIG_PREFIX}{model}") + "$",
                "match_path": source.get("match_path"),
                "prompt_cost": source["prompt_cost"],
                "completion_cost": source["completion_cost"],
                "prompt_cost_details": source.get("prompt_cost_details"),
                "completion_cost_details": source.get("completion_cost_details"),
                "start_time": source.get("start_time"),
                "prompt_tokens_above": source.get("prompt_tokens_above"),
            }
            ls_api("model-price-map", "POST", {k: v for k, v in body.items() if v is not None})
            print(f"price   {name} created from built-in {model}")


def gateway_call(path: str, headers: dict, body: dict) -> tuple[int, str]:
    req = urllib.request.Request(
        f"{GATEWAY_URL}{path}", data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", **headers}, method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            return resp.status, resp.read().decode()[:200]
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode()[:300]


def smoke_test() -> bool:
    key = load_env().get("ROSETTA_EVAL_KEY") or os.environ.get("ROSETTA_EVAL_KEY")
    if not key:
        print("smoke test: no ROSETTA_EVAL_KEY")
        return False
    ok = True
    for model in ANTHROPIC_MODELS:
        status, text = gateway_call(
            "/v1/messages", {"X-Api-Key": key, "anthropic-version": "2023-06-01"},
            {"model": f"custom/{CONFIG_PREFIX}{model}", "max_tokens": 16,
             "messages": [{"role": "user", "content": "Reply with the single word: ok"}]})
        print(f"custom/{CONFIG_PREFIX}{model} (messages): {status}" + ("" if status == 200 else f" {text}"))
        ok &= status == 200
    for model in OPENAI_MODELS:
        status, text = gateway_call(
            "/v1/responses", {"Authorization": f"Bearer {key}"},
            {"model": f"custom/{CONFIG_PREFIX}{model}", "input": "Reply with the single word: ok"})
        print(f"custom/{CONFIG_PREFIX}{model} (responses): {status}" + ("" if status == 200 else f" {text}"))
        ok &= status == 200
    return ok


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="smoke-test only")
    args = parser.parse_args()
    if not args.check:
        ensure_eval_key()
        ensure_configs()
        ensure_prices()
    return 0 if smoke_test() else 1


if __name__ == "__main__":
    sys.exit(main())
