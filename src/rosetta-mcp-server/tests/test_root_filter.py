"""INSTRUCTION_ROOT_FILTER limits which top-level instruction folders are served.

The real DocumentClient, document cache, bundler and tools run over a fake
dataset that pages like RAGFlow and returns SDK ``Document`` objects.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from ragflow_sdk.modules.document import Document

from rosetta_mcp.clients.doc_cache import InstructionDocCache
from rosetta_mcp.clients.document import DocumentClient
from rosetta_mcp.config import RosettaConfig
from rosetta_mcp.services.bundler import Bundler
from rosetta_mcp.services.query_builder import QueryBuilder
from rosetta_mcp.tools.instructions import (
    get_context_instructions,
    list_instructions,
    query_instructions,
)
from rosetta_mcp.tools.resources import read_instruction_resource
from test_tool_contracts import _DatasetLookup, make_call_ctx

_PACKAGE_ROOT = Path(__file__).resolve().parents[1]
_LOGGER = "rosetta_mcp.tracing"

# (filter, ids of the documents it must serve)
_FILTERS = [
    pytest.param([], "abc", id="empty"),
    pytest.param(["core"], "a", id="matching"),
    pytest.param(["GRID"], "b", id="mixed-case"),
    pytest.param(["core", "grid"], "ab", id="two-folders"),
    pytest.param(["nope"], "", id="not-matching"),
]


def _raw(doc_id: str, domain: object, path: str, *, name: str | None = None) -> dict:
    meta: dict = {
        "tags": ["rosetta-bootstrap", "workflow", "shared", f"workflow-tag-of-doc-{doc_id}"],
        "resource_path": path,
    }
    if domain is not None:
        meta["domain"] = domain
    return {"id": doc_id, "name": name or path.rsplit("/", 1)[-1], "meta_fields": meta}


def _abc() -> list[dict]:
    return [
        _raw("a", "core", "workflows/a.md"),
        _raw("b", "Grid", "workflows/b.md"),
        _raw("c", None, "workflows/c.md"),
    ]


class _Response:
    def __init__(self, docs: list[dict]):
        self._docs = docs

    def json(self) -> object:
        return {"code": 0, "data": {"docs": self._docs}}


class _Dataset:
    id = "instruction-dataset"
    name = "aia-r3"
    document_count = 0
    rag = None

    def __init__(self, raw: list[dict]):
        self.raw = raw
        self.requests = 0

    def _page(self, docs: list[dict], page: int, page_size: int) -> list[dict]:
        self.requests += 1
        return json.loads(json.dumps(docs[(page - 1) * page_size : page * page_size]))

    def list_documents(self, id=None, name=None, keywords=None, page=1, page_size=30):
        found = [
            d for d in self.raw
            if (not id or d["id"] == id) and (not keywords or keywords in d["name"])
        ]
        return [Document(None, d) for d in self._page(found, page, page_size)]

    def get(self, path, params):
        tags = {c["value"] for c in json.loads(params["metadata_condition"])["conditions"]}
        found = [d for d in self.raw if tags & set(d["meta_fields"]["tags"])]
        return _Response(self._page(found, params["page"], params["page_size"]))


@pytest.fixture(autouse=True)
def _fake_download(monkeypatch):
    monkeypatch.setattr(Document, "download", lambda self: f"BODY-{self.id}".encode())


class _Server:
    def __init__(self, root_filter: list[str], raw: list[dict] | None = None, ragflow=None):
        self.dataset = _Dataset(_abc() if raw is None else raw)
        self.client = DocumentClient(root_filter=root_filter)
        self.cache = InstructionDocCache(self.client)
        self.bundler = Bundler(self.client)
        self.ctx = make_call_ctx(
            ragflow=ragflow, dataset_lookup=_DatasetLookup(datasets=[self.dataset])
        )

    async def query(self, **kwargs) -> str:
        return await query_instructions(
            self.ctx, self.client, self.bundler, QueryBuilder(), **kwargs
        )

    async def context(self) -> str:
        return await get_context_instructions(
            self.ctx, self.client, self.bundler, QueryBuilder(), self.cache
        )

    async def listing(self, path: str, fmt: str | None = None) -> str:
        return await list_instructions(self.ctx, self.cache, self.bundler, path, fmt)

    async def resource(self, path: str) -> str:
        return await read_instruction_resource(
            path, self.ctx, self.client, self.bundler, self.cache
        )


def _bodies(result: str) -> str:
    return "".join(i for i in "abc" if f"BODY-{i}" in result)


def _paths(result: str) -> str:
    return "".join(i for i in "abc" if f"workflows/{i}.md" in result)


@pytest.mark.asyncio
@pytest.mark.parametrize("root_filter,served", _FILTERS)
@pytest.mark.parametrize("kwargs", [{"tags": ["shared"]}, {"query": ".md"}], ids=["tags", "keywords"])
async def test_query_instructions(root_filter, served, kwargs):
    result = await _Server(root_filter).query(**kwargs)
    assert _bodies(result) == served
    if not served:
        assert result == "No instructions found"


@pytest.mark.asyncio
@pytest.mark.parametrize("root_filter,served", _FILTERS)
async def test_context_instructions_and_workflows_listing(root_filter, served):
    result = await _Server(root_filter).context()
    assert _bodies(result) == served
    if served:
        workflows = result.split("ALL AVAILABLE WORKFLOWS", 1)[1]
        assert workflows.count("\n- `") == len(served)
    else:
        assert result == "No instructions found"


@pytest.mark.asyncio
@pytest.mark.parametrize("root_filter,served", _FILTERS)
@pytest.mark.parametrize("path,fmt", [("workflows", None), ("workflows", "flat"), ("all", None), ("all", "flat")])
async def test_list_instructions_files(root_filter, served, path, fmt):
    result = await _Server(root_filter).listing(path, fmt)
    assert _paths(result) == served


@pytest.mark.asyncio
@pytest.mark.parametrize("root_filter,served", _FILTERS)
async def test_list_instructions_root_folders(root_filter, served):
    raw = [_raw("a", "core", "rules/a.md"), _raw("b", "Grid", "skills/b.md"), _raw("c", None, "agents/c.md")]
    result = await _Server(root_filter, raw).listing("/", "flat")
    expected = {"a": "rules", "b": "skills", "c": "agents"}
    for doc_id, folder in expected.items():
        assert (folder in result.split("\n")) == (doc_id in served)
    if not served:
        assert result == "No children found for path prefix: /"


@pytest.mark.asyncio
@pytest.mark.parametrize("root_filter,served", _FILTERS)
async def test_resource_read(root_filter, served):
    server = _Server(root_filter)
    for doc_id in "abc":
        result = await server.resource(f"workflows/{doc_id}.md")
        if doc_id in served:
            assert _bodies(result) == doc_id
        else:
            assert result == f"Error: No documents found for resource path: workflows/{doc_id}.md"


@pytest.mark.asyncio
async def test_semantic_lookup_does_not_add_a_filtered_document():
    ragflow = SimpleNamespace(retrieve=lambda **_: [SimpleNamespace(document_id="b")])
    result = await _Server(["core"], ragflow=ragflow).query(query="a.md", topic="anything")
    assert _bodies(result) == "a"


def _doc(meta: object) -> SimpleNamespace:
    return SimpleNamespace(id="d", name="d.md", meta_fields=meta)


class _OneDocDataset:
    def __init__(self, meta: object):
        self.doc = _doc(meta)

    def list_documents(self, **_):
        return [self.doc]


@pytest.mark.parametrize(
    "meta",
    [
        pytest.param({"domain": " Core "}, id="dict"),
        pytest.param(json.dumps({"domain": "CORE"}), id="json-string"),
        pytest.param(Document(None, {"meta_fields": {"domain": "core"}}).meta_fields, id="sdk-object"),
    ],
)
def test_folder_is_read_from_every_metadata_form(meta):
    assert len(DocumentClient(root_filter=["core"]).list_docs(_OneDocDataset(meta))) == 1
    assert DocumentClient(root_filter=["grid"]).list_docs(_OneDocDataset(meta)) == []


@pytest.mark.parametrize(
    "meta",
    [
        pytest.param(None, id="no-metadata"),
        pytest.param({}, id="missing"),
        pytest.param({"domain": "  "}, id="blank"),
        pytest.param({"domain": 5}, id="number"),
        pytest.param({"domain": ["core"]}, id="list"),
        pytest.param("{core", id="unreadable-json"),
        pytest.param('["core"]', id="json-not-object"),
        pytest.param(Document(None, {"meta_fields": {"tags": []}}).meta_fields, id="sdk-object-without"),
    ],
)
def test_document_without_a_readable_folder_is_not_served(meta):
    assert DocumentClient(root_filter=["core", ""]).list_docs(_OneDocDataset(meta)) == []


def test_allowed_documents_on_later_pages_are_found():
    raw = [_raw(str(i), "grid" if i < 2500 else "core", f"x/{i}.md") for i in range(2503)]
    docs = DocumentClient(root_filter=["core"]).list_docs(_Dataset(raw), page_size=1000)
    assert [d.id for d in docs] == ["2500", "2501", "2502"]


def test_page_size_limits_the_allowed_documents():
    raw = [_raw(str(i), "grid" if i % 2 else "core", f"x/{i}.md") for i in range(20)]
    docs = DocumentClient(root_filter=["core"]).list_docs(_Dataset(raw), page_size=3)
    assert [d.id for d in docs] == ["0", "2", "4"]


def test_lookup_by_id_reads_one_page():
    dataset = _Dataset(_abc())
    assert DocumentClient(root_filter=["core"]).list_docs(dataset, doc_id="b", page_size=1) == []
    assert dataset.requests == 1


def test_no_filter_reads_one_page():
    dataset = _Dataset(_abc())
    assert [d.id for d in DocumentClient().list_docs(dataset, page_size=2)] == ["a", "b"]
    assert dataset.requests == 1


def test_a_repeating_page_ends_the_reading():
    class _Repeating(_Dataset):
        def list_documents(self, **_):
            self.requests += 1
            assert self.requests < 10, "reading did not stop"
            return [Document(None, d) for d in self.raw]

    dataset = _Repeating([_raw("1", "grid", "x/1.md"), _raw("2", "grid", "x/2.md")])
    assert DocumentClient(root_filter=["core"]).list_docs(dataset, page_size=2) == []
    assert dataset.requests == 2


@pytest.mark.asyncio
async def test_keyword_fallback_is_decided_on_allowed_documents():
    raw = [
        _raw("b", "grid", "x/b.md", name="alpha beta.md"),
        _raw("a", "core", "x/a.md", name="beta.md"),
    ]
    result = await _Server(["core"], raw).query(query="alpha beta")
    assert _bodies(result) == "a"


@pytest.mark.asyncio
async def test_thresholds_count_allowed_documents():
    raw = [_raw(str(i), "core" if i < 4 else "grid", f"x/{i}.md") for i in range(30)]
    result = await _Server(["core"], raw).query(tags=["shared"])
    assert not result.startswith("Error:")
    assert result.count("BODY-") == 4


def _fingerprint(monkeypatch, value: str):
    from rosetta_mcp.server import _config_fingerprint

    monkeypatch.setenv("INSTRUCTION_ROOT_FILTER", value)
    return _config_fingerprint(RosettaConfig.from_env())


def test_response_cache_key_differs_between_filters(monkeypatch):
    keys = [_fingerprint(monkeypatch, v) for v in ("", "core", "grid", "core,grid")]
    assert len(set(keys)) == len(keys)


def test_response_cache_key_ignores_order_and_repeats(monkeypatch):
    assert _fingerprint(monkeypatch, "Grid, core, grid") == _fingerprint(monkeypatch, "core,grid")


def test_server_uses_the_configured_filter():
    code = (
        "from types import SimpleNamespace as S\n"
        "from rosetta_mcp import server\n"
        "docs = [S(id=d, name=d, meta_fields={'domain': d}) for d in ('core', 'grid')]\n"
        "found = server._DOCUMENT_CLIENT.list_docs(S(list_documents=lambda **_: docs))\n"
        "print('SERVED', [d.id for d in found])\n"
        "print('CACHE KEY HAS FILTER', ('core',) in server._tool_cache_key('t')[0])\n"
    )
    env = {**os.environ, "INSTRUCTION_ROOT_FILTER": "Core"}
    done = subprocess.run(
        [sys.executable, "-c", code], cwd=_PACKAGE_ROOT, env=env,
        capture_output=True, text=True, timeout=60, check=True,
    )
    assert "SERVED ['core']" in done.stdout
    assert "CACHE KEY HAS FILTER True" in done.stdout


def _warnings(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING and r.name == _LOGGER]


def test_full_listing_warns_when_the_filter_matches_nothing(caplog):
    with caplog.at_level(logging.WARNING, logger=_LOGGER):
        DocumentClient(root_filter=["nope"]).list_docs(_Dataset(_abc()), page_size=10000)
    nothing, without_folder = _warnings(caplog)
    assert "nope" in nothing and "core" in nothing and "grid" in nothing
    assert "1 document(s) without a folder" in without_folder


def test_full_listing_warns_about_documents_without_a_folder(caplog):
    with caplog.at_level(logging.WARNING, logger=_LOGGER):
        DocumentClient(root_filter=["core"]).list_docs(_Dataset(_abc()), page_size=10000)
    (message,) = _warnings(caplog)
    assert "1 document(s) without a folder" in message


@pytest.mark.parametrize(
    "root_filter,kwargs",
    [([], {}), (["nope"], {"keywords": "md"}), (["nope"], {"doc_id": "a"}), (["nope"], {"name": "a.md"})],
    ids=["no-filter", "keywords", "id", "name"],
)
def test_no_warning_without_filter_or_on_a_query(caplog, root_filter, kwargs):
    with caplog.at_level(logging.WARNING, logger=_LOGGER):
        DocumentClient(root_filter=root_filter).list_docs(_Dataset(_abc()), **kwargs)
    assert _warnings(caplog) == []
