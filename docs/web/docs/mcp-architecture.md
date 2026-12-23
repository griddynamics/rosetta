---
layout: docs
title: MCP Architecture
permalink: /docs/mcp-architecture/
---

# MCP Architecture

**Who is this for?** Contributors working on the `rosetta-mcp` server, RAGFlow, the Rosetta CLI, or diagnosing MCP-mode behavior.

**When should I read this?** After [Architecture](/rosetta/docs/architecture/). MCP is the secondary, optional delivery mode — plugins are primary and most teams don't need MCP. MCP serves teams that want centrally managed, always-fresh instructions with nothing copied into the repository.

Covers: the full MCP pipeline (Instructions Repo → CLI → RAGFlow → `rosetta-mcp` server → IDE), environments, RAGFlow (datasets, processing pipeline), Rosetta CLI (publish/parse/verify commands, auto-tagging), transports (Streamable HTTP + OAuth, STDIO), authentication, VFS resource paths and auto-tagging (tag-based retrieval), MCP tools and the `rosetta://{path}` resource, document bundling, listings, and context overflow prevention. The [command aliases](/rosetta/docs/architecture/#command-aliases) themselves are mode-agnostic and documented in Architecture; in MCP mode they are bound to server calls by `mcp-files-mode.md`, and generated shells use `ACQUIRE <path> FROM KB` verbatim.

---

## System Overview

<img src="{{ '/assets/architecture/mcp-delivery.svg' | relative_url }}" alt="MCP delivery pipeline" width="100%"/>

<sub>Solid arrows show instruction content moving toward the coding agent; dashed arrows show authentication and optional server state. Diagram source: [`docs/web/assets/architecture/mcp-delivery.d2`](https://github.com/griddynamics/rosetta/blob/main/docs/web/assets/architecture/mcp-delivery.d2).</sub>

Instructions flow downstream: files are published by the CLI into RAGFlow, served by Rosetta MCP to IDEs. Rosetta does not see or process your source code — by design, it only delivers knowledge and instructions.

Plugins have their own, separate delivery pipeline (generator, not CLI/RAGFlow) — see [Architecture — System Overview](/rosetta/docs/architecture/#system-overview) and [Plugin Delivery Flow](/rosetta/docs/architecture/#plugin-delivery-flow).

---

## Rosetta MCP Server

The MCP server is the guiding layer between IDEs and the knowledge base. It exposes guardrails and common best practices, and provides a structured menu of available instructions; the coding agent selects what it needs, and Rosetta delivers only those — preventing context overload. Published on PyPI as `rosetta-mcp`. Built on [FastMCP v3](https://gofastmcp.com/) (latest stable) with [OAuthProxy](https://gofastmcp.com/servers/auth/oauth-proxy) for authentication and [RAGFlow](https://ragflow.io/) as the document engine backend. Speaks in VFS resource paths, adds context headers describing what information means and how to use it, and controls context size automatically.

**Transport options:**
- **Streamable HTTP with OAuth** (default). Stateful: the server holds session state and can issue callbacks to the IDE. Zero local dependencies. Cursor, Claude Code, and Codex connect directly. When scaling to multiple replicas, sticky sessions are required (see [Deployment](/rosetta/docs/deployment/)).
- **STDIO** for environments with limited internet access. Runs `uvx rosetta-mcp` locally with API key auth.

**Authentication:** HTTP uses OAuth 2.1 via [OAuthProxy](https://gofastmcp.com/servers/auth/oauth-proxy) (supports any provider: Keycloak, GitHub, Google, Azure). Cached token introspection. STDIO uses `ROSETTA_API_KEY`.

**Key environment variables:** `ROSETTA_SERVER_URL`, `ROSETTA_API_KEY`, `REDIS_URL`. `INSTRUCTION_ROOT_FILTER` serves only the listed top-level folders; empty serves all ([details](#instruction-root-filter)).

For MCP setup across all IDEs, see [Get Started](https://griddynamics.github.io/rosetta/#quick-start).

## Environments

- **Rosetta Server (RAGFlow) prod:** `[RAGFlow production server URL]` — document engine backend, dataset management, API keys
- **Rosetta Server (RAGFlow) dev:** `[RAGFlow development server URL]` — dev instance for testing publishes
- **Rosetta HTTP MCP prod:** `[rosetta MCP production server URL]` — production MCP endpoint for end users
- **Rosetta HTTP MCP dev:** `[rosetta MCP development server URL]` — dev MCP endpoint for integration testing

> **Note:** The repo's `.mcp.json` (Claude Code contributor config) intentionally points to the **dev** MCP endpoint. Contributors developing Rosetta connect to dev so their in-progress instruction changes are reflected immediately. End users should connect to the production endpoint — see [MCPs Installation](/rosetta/docs/mcps/).

## RAGFlow (Rosetta Server)

RAGFlow is the document storage and retrieval engine. Rosetta uses it for ingestion, parsing, embedding, and search. Not exposed to end users directly.

**Deployment:** Local via Docker Compose at `http://localhost:80` (development) or hosted instance (production).

**Processing pipeline:** Upload (upsert by deterministic UUID) → Parse (server-side) → Chunk → Embed → Index. Repeated publishes are idempotent.

**Datasets:**

| Dataset | Purpose |
|---|---|
| `aia` | Base fallback (files without a release) |
| `aia-r1` | R1 release (out of support) |
| `aia-r2` | R2 release (previous; backports only) |
| `aia-r3` | R3 release (current) |

Instruction dataset names auto-generated from template `aia-{release}`.

All prefixes are internal only, it must not be exposed or received. This prevents cross-dataset security issues. Any user of MCP must not be aware of those existence.

**Metadata per document:** tags, domain, release, content_hash (MD5), resource_path, sort_order, frontmatter, original_path, line_count.

## Rosetta CLI

The CLI (`rosetta-cli`, published on PyPI) publishes instructions from the instructions repository into RAGFlow. It handles change detection, metadata extraction, frontmatter parsing, and auto-tagging.

**Requirements-first:** spec-before-code from `docs/REQUIREMENTS/rosetta-cli/` (authoritative; code follows).

**Core commands:**

| Command | What it does |
|---|---|
| `uvx rosetta-cli@latest publish instructions` | Publish changed files (incremental, MD5-based) |
| `uvx rosetta-cli@latest publish instructions --force` | Republish all files regardless of changes |
| `uvx rosetta-cli@latest publish instructions --dry-run` | Preview what would be published |
| `parse` | Trigger server-side document parsing |
| `verify` | Test connection and health |
| `list-dataset --dataset aia-r3` | List documents in a dataset |
| `cleanup-dataset --dataset aia-r3` | Delete documents from a dataset |

**Critical rule:** Always publish the entire `/instructions` folder. Never subfolders or single files (breaks tag extraction).

**Change detection:** MD5 hash of content and metadata. Only modified files publish (~77% time savings). Recognized text files must be valid UTF-8; binary content is hashed from its raw bytes. If any local file fails to read, duplicate and orphan cleanup is skipped for that run and the file is reported as failed. Use `--force` to bypass.

**Auto-tagging and metadata extraction.** The CLI reads each file during publishing and extracts everything MCP needs to serve it efficiently:
- **Tags:** all folder names + filename + composite pairs/triples (`core/skills`, `r3/core/skills`, etc.). These are what the typed load aliases query against.
- **Frontmatter:** parsed from file content, saved as metadata. Exposed later in `<rosetta:file>` attributes so agents see document structure without loading full content.
- **Resource path:** `skills/planning/SKILL.md` (top-level folder prefix stripped). This is the VFS path used everywhere in MCP.
- **Domain** (the top-level folder under the release: `core`), **release** (`r3`), **collection** (`aia-r3`): derived from folder structure.
- **Title:** `[r3][core][skills][planning] SKILL.md` (tag-in-title format).

**Environment:** `.env.dev` (dev RAGFlow) or `.env.prod` (production). Switch with `cp .env.dev .env`.

For deployment details, see [Deployment](/rosetta/docs/deployment/).

## Authentication

HTTP uses OAuth 2.1 via FastMCP's proxy layer (supports any provider: Keycloak, GitHub, Google, Azure). STDIO uses `ROSETTA_API_KEY`. For the two-leg proxy architecture, scope separation, and token lifecycle details, see [AUTHENTICATION.md](https://github.com/griddynamics/rosetta/blob/main/docs/mcp/AUTHENTICATION.md).

Three OAuth modes controlled by `ROSETTA_OAUTH_MODE`:

**`oauth` mode** (default) — generic OAuth 2.0 with token introspection:

| Env var | Purpose |
|---|---|
| `ROSETTA_OAUTH_AUTHORIZATION_ENDPOINT` | Upstream IdP authorization URL |
| `ROSETTA_OAUTH_TOKEN_ENDPOINT` | Upstream IdP token URL |
| `ROSETTA_OAUTH_INTROSPECTION_ENDPOINT` | Upstream IdP introspection URL |
| `ROSETTA_OAUTH_CLIENT_ID` | Pre-registered IdP client ID |
| `ROSETTA_OAUTH_CLIENT_SECRET` | IdP client secret |
| `ROSETTA_OAUTH_BASE_URL` | Public URL of Rosetta MCP |
| `ROSETTA_JWT_SIGNING_KEY` | Secret for signing FastMCP JWTs |
| `ROSETTA_OAUTH_REVOCATION_ENDPOINT` | *(optional)* Token revocation URL |
| `ROSETTA_OAUTH_CALLBACK_PATH` | *(optional)* Callback path (default: `/auth/callback`) |
| `ROSETTA_OAUTH_REQUIRED_SCOPES` | *(optional)* Scopes required on tokens |
| `ROSETTA_OAUTH_VALID_SCOPES` | *(optional)* Scopes advertised in `.well-known` |
| `ROSETTA_OAUTH_EXTRA_SCOPES` | *(optional)* Scopes forwarded to IdP authorize endpoint |

Upstream IdP issues opaque tokens; Rosetta introspects them on each request via `IntrospectionTokenVerifier`. Cached 15 min.

**`oidc` mode** — OIDC auto-discovery with local JWT verification:

| Env var | Purpose |
|---|---|
| `ROSETTA_OAUTH_OIDC_CONFIG_URL` | IdP OIDC discovery URL (`.well-known/openid-configuration`) |
| `ROSETTA_OAUTH_CLIENT_ID` | Pre-registered IdP client ID |
| `ROSETTA_OAUTH_CLIENT_SECRET` | IdP client secret |
| `ROSETTA_OAUTH_BASE_URL` | Public URL of Rosetta MCP |
| `ROSETTA_JWT_SIGNING_KEY` | Secret for signing FastMCP JWTs |
| `ROSETTA_OAUTH_CALLBACK_PATH` | *(optional)* Callback path (default: `/auth/callback`) |
| `ROSETTA_OAUTH_REQUIRED_SCOPES` | *(optional)* Scopes required on tokens |
| `ROSETTA_OAUTH_EXTRA_SCOPES` | *(optional)* Scopes forwarded to IdP authorize endpoint |

Rosetta fetches IdP endpoints automatically from the discovery doc; tokens are JWTs verified locally via JWKS. No per-request introspection calls.

**`github` mode** — GitHub OAuth via [GitHubProvider](https://gofastmcp.com/integrations/github):

| Env var | Purpose |
|---|---|
| `ROSETTA_OAUTH_CLIENT_ID` | GitHub OAuth App Client ID |
| `ROSETTA_OAUTH_CLIENT_SECRET` | GitHub OAuth App Client Secret |
| `ROSETTA_OAUTH_BASE_URL` | Public URL of Rosetta MCP (HTTPS required in production) |
| `ROSETTA_JWT_SIGNING_KEY` | Secret for signing FastMCP JWTs |
| `ROSETTA_OAUTH_CALLBACK_PATH` | *(optional)* Callback path (default: `/auth/callback`) |
| `ROSETTA_OAUTH_REQUIRED_SCOPES` | *(optional)* Required GitHub scopes (default: `user`) |

GitHub endpoints are hardcoded. Tokens are validated via the GitHub API (`https://api.github.com/user`). User identity is extracted from GitHub profile (login, name, email).

All three modes issue FastMCP JWTs to MCP clients and store upstream tokens in Redis (encrypted with `FERNET_KEY`). MCP clients never see IdP tokens; the IdP never sees FastMCP JWTs.

## Redis Schema Migrations

`rosetta_mcp/migrations.py` runs sequential schema migrations against Redis on every server startup via the FastMCP lifespan hook. Migrations are numbered methods (`_migrate_to_N`); only those ahead of the stored version run.

**Key details:**
- Version tracked in `rosetta:redis-schema-version` (plain integer)
- Distributed lock (`rosetta:migration-lock`, 60 s TTL) deduplicates runs across pods on rolling deploys. Best-effort, not a guarantee: the TTL is never extended, so a run that outlives it loses the lock while still working. Release is fenced by a per-run token, so a run that lost the lock cannot delete another pod's fresh one
- What actually makes multi-replica deploys safe is that every migration is idempotent and the version is re-read under the lock before any migration runs — not the lock itself. A migration may therefore run more than once
- All migration activity logged at `INFO` level under `rosetta_mcp.migrations`

**Current migrations:**

| Version | What it does |
|---|---|
| 1 | Baseline no-op — marks pre-migration deployments as version 1 |
| 2 | Flushes `mcp-oauth-proxy-clients:*` keys so DCR/CIMD clients re-register with correct `required_scopes` |
| 3 | Deletes OAuth records (`mcp-upstream-tokens`, `mcp-oauth-proxy-clients`, `mcp-oauth-transactions`, `mcp-authorization-codes`, `mcp-jti-mappings`, `mcp-refresh-tokens`) stored without Fernet encryption, before `FERNET_KEY` was required with `REDIS_URL`; encrypted records are kept |

**Adding a migration:** add `_migrate_to_N`, bump `LATEST_REDIS_SCHEMA_VERSION = N`, deploy.

## VFS and Tags

Everything MCP works with is VFS (virtual file system) resource paths. The CLI strips the top-level folder prefix during publishing, so `core/skills/planning/SKILL.md` loses its first segment. That is why filenames must be globally unique across the whole tree: two folders cannot both own `skills/planning/SKILL.md`. Files at the same resource path get bundled together.

**Tags are the primary access mechanism.** Typed load aliases (`USE SKILL`, `READ RULE`, `APPLY PHASE`, ...) query by tags, which provides the most direct and fastest access. The CLI's auto-tagging was designed specifically for this: every folder name, filename, and composite pair/triple becomes a tag, so agents can request exactly what they need. Keyword search (`query_instructions(query=...)`) remains an MCP-level fallback for discovery.

## MCP Tools

Three tools and one resource are exposed to agents.

| Tool | Purpose |
|---|---|
| `get_context_instructions` | MCP bootstrap gate: loads `bootstrap-alwayson.md` |
| `query_instructions` | Fetch instruction docs by tags (primary) or keyword search (fallback) |
| `list_instructions` | Browse the VFS hierarchy (flat listing of immediate children) |

**Resource:** `rosetta://{path}` reads bundled instruction documents by VFS resource path.

## Bundler

The Bundler merges multiple documents at the same VFS resource path into a single XML response. Filenames are globally unique across the tree, so a deployment normally has one document per path; the merge exists for deployments that publish more than one instructions repository into the same collection:

```xml
<rosetta:file id="..." dataset="..." path="skills/planning/SKILL.md" name="..." tags="..." frontmatter="...">
  [document content from core]
</rosetta:file>
<rosetta:file id="..." dataset="..." path="skills/planning/SKILL.md" name="..." tags="..." frontmatter="...">
  [document content from a second publishing source]
</rosetta:file>
```

Documents sorted by `sort_order` (default: 1000000), then by name.

### Instruction root filter

`INSTRUCTION_ROOT_FILTER` is a comma-separated list of instruction roots (top-level folders under the release). Its purpose is to restrict what a deployment serves.

When it is empty (the default), everything is served. When it is set, the server serves only documents from the named folders, everywhere it returns instruction content or shows that it exists: tag and keyword search, the lookup after semantic search, `get_context_instructions` and its workflows listing, `list_instructions` and `rosetta://` resources.

- **Matching.** The publisher stores a document's top-level folder under the release in its `domain` metadata. The server trims it and compares it with the listed names without regard to case.
- **Unknown folder.** A document with missing, empty, non-text or unreadable folder metadata is not served. A file directly under the release folder has `domain: instructions`.
- **Roots are top-level folders.** `instructions/r3/` holds one: `core`, so `INSTRUCTION_ROOT_FILTER=CORE` serves all of it. A filter value has to name every folder you want.
- **Nothing allowed.** Each tool gives its usual empty result, and a path in a filtered-out folder gets the same answer as a path that does not exist.
- **Logs.** When the server loads the full document list (cached for 30 minutes), it logs a `WARNING` if the filter matches none of the documents, naming the filter and the folders found, and another with the number of documents without a folder.

**Upgrading.** Earlier versions parsed this variable and did not apply it. A deployment that already sets it starts being restricted, and a value that names no real folder serves nothing.

Plugin mode has no runtime Bundler. The generator selects folders at build time instead, via `--domain` and the `plugins.json` catalog. See [Architecture — Instruction Structure](/rosetta/docs/architecture/#instruction-structure).

## Listing

Listing shows what exists in the VFS without loading content. Implemented by `list_instructions` to browse the instruction hierarchy. Two formats:

**XML format** (default) includes metadata attributes:
```xml
<rosetta:folder dataset="..." path="skills/" />
<rosetta:folder dataset="..." path="rules/" />
<rosetta:file id="..." path="skills/planning/SKILL.md" name="..." tag="skills/planning/SKILL.md" frontmatter="..." />
```

**Flat format** returns resource paths only:
```
skills/planning/SKILL.md
skills/coding/SKILL.md
rules/guardrails.md
```

A full instruction suite listing is ~400 tokens. Frontmatter attributes (extracted by CLI during publishing) let agents understand document purpose from the listing alone, without follow-up reads.

## Context Overflow Prevention

MCP manages context size through two mechanisms:

- **Query list threshold (5).** When `query_instructions` matches 5 or fewer documents, MCP returns full bundled content. When more than 5 match, it returns a listing instead, with a header guiding the agent to load specific files by their unique tags. This keeps responses bounded regardless of knowledge base size.
- **Context headers.** Every MCP response includes a descriptive header explaining what the returned information is and how to act on it.

---

## MCP Delivery Flow

```
Instructions Repo ──► CLI (publish) ──► RAGFlow ──► Rosetta MCP ──► Target Repo + IDE
```

1. **Publish.** CLI reads `.md` files from instructions repo, extracts tags + frontmatter + metadata, generates deterministic UUID, upserts into dataset.
2. **Index.** RAGFlow parses, chunks, embeds, indexes for full-text and semantic search.
3. **Serve.** The agent calls `get_context_instructions` once per session (MCP bootstrap gate), then loads instructions on demand via `query_instructions`/`list_instructions` by tag; `mcp-files-mode.md` binds the typed command aliases to these calls.

Runtime behavior after instructions are loaded — prepare, route, execute — is identical across delivery modes; see [Architecture — Bootstrap Flow](/rosetta/docs/architecture/#bootstrap-flow). Plugins have their own, separate delivery flow (generate once, ship, load locally) — see [Architecture — Plugin Delivery Flow](/rosetta/docs/architecture/#plugin-delivery-flow).

---

## Development

### Prerequisites

MUST use the same venv as the rest of the repo: `venv/`.
There are `.env.dev` and `.env.prod`.
MUST not read any .env files.

### Publishing Instructions

Publish instructions to remote IMS server:

```bash
cp .env.dev .env
uvx rosetta-cli@latest publish instructions
```

Additional publish examples:
- `cp .env.dev .env && PYTHONPATH=src/rosetta-cli venv/bin/python -m rosetta_cli publish ./instructions --dry-run`
- `cp .env.dev .env && PYTHONPATH=src/rosetta-cli venv/bin/python -m rosetta_cli publish ./instructions`
- DO NOT FILTER OUT THE OUTPUT AS YOU WILL MISS IMPORTANT INFORMATION

### Validation

MUST validate MCP changes using `.env.dev` and `src/rosetta-mcp-server/validation/verify_mcp.py` (testing harness of MCP itself).
Integrate new features to this testing harness if needed and easy.
MUST execute `venv/bin/python scripts/pre_commit.py` from repository root. Never filter/grep/tail its output.
Entire `verify_mcp.py` and ALL tests must work.
Always run `verify_mcp.py`: with R3 only. When backporting a change to R2, also run it with `VERSION=r2`.
If REDIS-dependent feature is affected RUN verify_mcp.py with and without REDIS_URL (example: `execution_controller` tool).
Must run `src/validate-types.sh` if code was changed.
Do not tail or limit output of `verify_mcp.py`, it is short already.
Read first 100 lines of `verify_mcp.py` to get instructions ON HOW exactly it should all be done.

Validation command examples:
- `cp .env.dev .env && VERSION=r3 venv/bin/python src/rosetta-mcp-server/validation/verify_mcp.py`
- `cp .env.dev .env && REDIS_URL="redis://localhost:6379/0" VERSION=r3 venv/bin/python src/rosetta-mcp-server/validation/verify_mcp.py`

Validation notes discovered during real runs:
- MCP unit tests: `cd src/rosetta-mcp-server && PYTHONPATH=. ../venv/bin/pytest tests/` or `PYTHONPATH=src/rosetta-mcp-server venv/bin/pytest src/rosetta-mcp-server/tests`
- CLI unit tests: `cd src/rosetta-cli && PYTHONPATH=. ../../venv/bin/pytest tests/` or `PYTHONPATH=src/rosetta-cli venv/bin/pytest src/rosetta-cli/tests`
- `verify_mcp.py` flat-list validation must allow plain filenames for `r1` and hierarchical paths for `r2`/`r3`.

Must read [`docs/mcp/RAGFLOW.md`](https://github.com/griddynamics/rosetta/blob/main/docs/mcp/RAGFLOW.md) fully to understand RAGFlow actual implementation and known issues if CLI or MCP changes involve RAGFlow.

### Reference Sources (readonly, packages currently used)

`refsrc/fastmcp-3.3.1` contains source code of FastMCP v3. Use `https://gofastmcp.com/llms.txt` - fastmcp index of all dev docs. There is also `https://gofastmcp.com/llms-full.txt` but it is extremely large, it will not fit entirely your context window at all.
`refsrc/python-sdk-1.26.0` contains source code of MCP Python SDK.
`refsrc/ragflow-0.25.1` contains source code of RAGFlow Python SDK (v0.25.1+).

This is for reference purposes only: do not change, do not copy.

---

## Tradeoffs

- **RAGFlow as the knowledge layer.** Chunking, embedding, and search out of the box. Adds a deployment dependency (Docker or hosted). STDIO transport partially mitigates this.
- **Tags as primary access, not search.** Loading by tag is faster and more precise than keyword search. But requires the auto-tagging scheme to produce useful tags from folder structure.
- **XML bundling with threshold.** Structured `<rosetta:file>` output with metadata attributes. The threshold of 5 prevents context overflow by switching to listing mode. Requires agents to make follow-up requests for specific files. Plus `<rosetta:folder>`
- **Full-folder publishing only.** Prevents broken metadata extraction. Change detection keeps incremental publishes fast.
- **Copy-paste shells for native IDE features.** Coding agents expect subagents, skills, and commands in a specific format at a specific location in the repository. Copying real content there would make it stale against the instructions repo. MCP mode instead creates small proxy shells with proper frontmatter; each proxy's body is a raw `ACQUIRE <path> FROM KB` command that loads the actual content live. Shells stay in sync automatically; only the proxy is committed. (Plugins avoid this problem entirely — see [Architecture — Tradeoffs](/rosetta/docs/architecture/#tradeoffs).)
- **Single API key as dataset owner.** `ROSETTA_API_KEY` must belong to the owner of all datasets. Simplifies access control (one key sees everything), but that key is a high-value secret. Rotate it through your secrets manager.
- **Server-controlled VERSION.** `VERSION` is not set by clients. The server decides which release (r2, r3) to serve. Enables managed rollouts and prevents version drift across teams.
- **Streamable HTTP as default transport.** Stateful connections allow server-to-IDE callbacks and richer interaction. Requires sticky sessions when scaling horizontally. STDIO remains the escape hatch for limited-connectivity or single-user setups.
- **OAuthProxy over direct provider integration.** Bridges any OAuth provider to MCP's Dynamic Client Registration expectation. Adds a layer, but avoids coupling to a specific identity provider. `offline_access` scope enables authenticate-once behavior via refresh tokens.
- **FERNET_KEY for token encryption at rest.** OAuth tokens in Redis are encrypted, not stored plain. Adds a secret that is required whenever `REDIS_URL` is set in HTTP mode, but prevents token theft if Redis is compromised.
- **Default model provisioning in RAGFlow.** Model API keys configured server-side via `local.service_conf.yaml`. Users get working models out of the box without individual setup. Centralizes API key management but means the server holds all provider credentials.

Mode-agnostic tradeoffs (release-based versioning, customization roots, command aliases, native plugin format) are documented in [Architecture — Tradeoffs](/rosetta/docs/architecture/#tradeoffs).

---

## Related Docs

- [Architecture](/rosetta/docs/architecture/) — system overview, plugin delivery flow, command aliases, bootstrap flow
- [MCPs Installation](/rosetta/docs/mcps/) — connecting IDEs to the MCP endpoint
- [Deployment](/rosetta/docs/deployment/) — running the server, scaling, sticky sessions
