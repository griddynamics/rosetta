"""What differs between Claude Code and Codex: command, isolation, session files, what was really loaded."""
import glob
import json
import os
import re
import shutil

from .base import TrialError, copy_tree, read_text, words

VOID = re.compile(r"(?i)rate.?limit|usage limit|hit your limit|overloaded|quota|credit balance|not logged in|authenticat"
                  r"|unauthorized|\b(401|403|429|500|502|503|529)\b|connection (error|failed|refused|reset)|waiting for network|stream disconnected")


def lines(path):
    for line in read_text(path).splitlines():
        if line.startswith("{"):
            try:
                yield json.loads(line)
            except ValueError:
                pass


class Claude:
    tool = "claude"
    env = {
        "DISABLE_AUTOUPDATER": "1",
        "ENABLE_CLAUDEAI_MCP_SERVERS": "false",
        "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
        "CLAUDE_CODE_DISABLE_ADVISOR_TOOL": "1",
        # headless default: background subagents are stopped 600 s after main's last turn; 0 = wait, as with a person
        "CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS": "0",
    }

    @staticmethod
    def place(build, slot, workspace):
        """The run's own copy of the plugin, under a neutral path. Returns the plugin folder."""
        name = "plugin"
        for e in glob.glob(os.path.join(build, ".claude-plugin", "plugin.json")):
            name = json.loads(read_text(e)).get("name", name)
        folder = os.path.join(slot, "plugins")
        os.makedirs(folder, exist_ok=True)
        copy_tree(build, os.path.join(folder, name))
        return os.path.join(folder, name)

    @staticmethod
    def command(agent, extra, permissions, plugin, workspace, last, sid):
        cmd = [agent.get("bin", "claude"), "-p", "--setting-sources", "project,local", "--strict-mcp-config",
               "--mcp-config", '{"mcpServers":{}}', "--output-format", "stream-json", "--verbose"]
        cmd += ["--model", agent["model"]] + (["--effort", agent["effort"]] if agent.get("effort") else [])
        cmd += ["--permission-mode", "bypassPermissions" if permissions == "bypass" else "acceptEdits"]
        cmd += ["--plugin-dir", plugin] if plugin else []
        cmd += ["--session-id", sid] if sid else ["--no-session-persistence"]
        return cmd + words(agent.get("args", [])) + words(extra)

    @staticmethod
    def loaded(stream):
        """What the session says it loaded, from its init event."""
        for e in lines(stream):
            if e.get("type") == "system" and e.get("subtype") == "init":
                return {"skills": sorted(e.get("skills", [])), "agents": sorted(e.get("agents", [])),
                        "mcp": sorted(str(m.get("name", m)) if isinstance(m, dict) else str(m) for m in e.get("mcp_servers", [])),
                        "plugins": sorted(p.get("path", "?") for p in e.get("plugins", []) if p.get("path") != "builtin")}
        return None

    @classmethod
    def preflight(cls, stream, plugin, workspace):
        """Leaks found by the free `/context` command, before anything is paid."""
        info = cls.loaded(stream)
        usage = next((e["context_usage"] for e in lines(stream) if e.get("context_usage")), None)
        if info is None or usage is None:
            return None, ["`/context` gave no answer: " + " ".join(read_text(stream)[-200:].split())]
        out = cls.plugin_problems(info, plugin)
        out += [f"MCP server {m}" for m in info["mcp"]] + [f"MCP tool {t.get('name', t)}" for t in usage.get("mcp_tools", [])[:5]]
        home = os.path.realpath(workspace) + os.sep
        out += [f"memory file {f['path']}" for f in usage.get("memory_files", [])
                if not os.path.realpath(f["path"]).startswith(home)]
        known = {"built-in", "projectSettings", "localSettings"} | ({"plugin"} if plugin else set())
        for kind, key in (("skills", "name"), ("agents", "agent_type")):
            bad = [i for i in usage.get(kind, []) if i.get("source") not in known]
            if bad:
                out.append(f"{len(bad)} {kind} from {'/'.join(sorted({str(i.get('source')) for i in bad}))}, such as {bad[0].get(key)}")
        return info, out

    @staticmethod
    def plugin_problems(info, plugin):
        want = [os.path.realpath(plugin)] if plugin else []
        got = [os.path.realpath(p) for p in info["plugins"]]
        return [f"plugin {p} loaded" for p in got if p not in want] + ["the variant's plugin was NOT loaded" for p in want if p not in got]

    @classmethod
    def after(cls, rec, plugin, workspace, expected, main):
        """Compare what the timed session loaded with the preflight."""
        info = cls.loaded(os.path.join(rec, "stream.jsonl"))
        if info is None:
            return ["the session never started"]
        out = cls.plugin_problems(info, plugin)
        for kind in ("skills", "agents", "mcp"):
            extra = set(info[kind]) ^ set((expected or info)[kind])
            if extra:
                out.append(f"{kind} differ from the preflight: {', '.join(sorted(extra)[:4])}")
        return out

    @staticmethod
    def result(rec, code):
        """(final message, outcome facts) from the stream."""
        results = [e for e in lines(os.path.join(rec, "stream.jsonl")) if e.get("type") == "result"]
        facts = {"cost_cli": max((e.get("total_cost_usd") or 0 for e in results), default=None)}
        err = read_text(os.path.join(rec, "stderr.log"))
        if not results:
            return "", dict(facts, error=" ".join(err[-300:].split()) or "no result event")
        last = results[-1]
        facts["denied"] = sum(len(e.get("permission_denials") or []) for e in results)
        if last.get("is_error"):
            facts["error"] = f"{last.get('subtype')} {last.get('api_error_status') or ''} {last.get('result') or ''}"[:300]
        stats = last.get("subagent_stats") or {}
        killed = sum((stats.get("killed") or {}).values()) if isinstance(stats.get("killed"), dict) else 0
        open_now = stats.get("spawned", 0) - stats.get("completed", 0) - stats.get("failed", 0) - killed
        if "Background tasks still running" in err:
            facts["unfinished"] = "the CLI stopped background work after main had ended"
        elif open_now > 0:
            facts["unfinished"] = f"main ended with {open_now} subagent(s) still open"
        return last.get("result") or "", facts

    @staticmethod
    def transcripts(env, sid, workspace, since, target):
        store = env.get("CLAUDE_CONFIG_DIR") or os.path.join(env["HOME"], ".claude")
        for path in glob.glob(os.path.join(store, "projects", "*", sid + ".jsonl")):
            shutil.copy2(path, target)
            if os.path.isdir(path[:-6]):
                shutil.copytree(path[:-6], os.path.join(target, sid), dirs_exist_ok=True)
            return os.path.join(target, sid + ".jsonl")
        return None


class Codex:
    tool = "codex"
    env = {}

    @staticmethod
    def place(build, slot, workspace):
        found = False
        for name in (".agents", ".codex"):
            if os.path.isdir(os.path.join(build, name)):
                shutil.copytree(os.path.join(build, name), os.path.join(workspace, name), symlinks=True, dirs_exist_ok=True)
                found = True
        if not found:
            raise TrialError(f"{build} holds no .agents or .codex folder")
        exclude = os.path.join(workspace, ".git", "info", "exclude")
        if os.path.isdir(os.path.dirname(exclude)):
            with open(exclude, "a", encoding="utf-8") as f:
                f.write("\n.agents/\n.codex/\n")
        return os.path.join(workspace, ".agents")

    @staticmethod
    def command(agent, extra, permissions, plugin, workspace, last, sid):
        cmd = [agent.get("bin", "codex"), "exec", "--ignore-user-config", "--skip-git-repo-check", "-m", agent["model"]]
        cmd += ["-c", f"model_reasoning_effort={agent['effort']}"] if agent.get("effort") else []
        cmd += ["-c", 'projects={%s={trust_level="trusted"}}' % json.dumps(workspace)]
        cmd += ["--dangerously-bypass-approvals-and-sandbox"] if permissions == "bypass" else ["-s", "workspace-write", "-c", 'approval_policy="never"']
        cmd += ["--dangerously-bypass-hook-trust"] if plugin else []
        for feature in ("apps", "plugins", "browser_use", "computer_use", "in_app_browser"):
            cmd += ["--disable", feature]
        return cmd + words(agent.get("args", [])) + words(extra) + ["-C", workspace, "--json", "-o", last, "-"]

    @staticmethod
    def after(rec, plugin, workspace, expected, main):
        """Codex shows what it loaded only in its rollout: skill folders, instruction files, MCP tools."""
        if not main:
            return ["no rollout found"]
        text = []
        for i, line in enumerate(read_text(main).splitlines()):
            if i > 15:
                break
            try:
                text.append(json.dumps(json.loads(line).get("payload", {}), ensure_ascii=False).replace("\\n", "\n").replace('\\"', '"'))
            except ValueError:
                pass
        text = "\n".join(text)
        out, roots = [], set(re.findall(r"^- `r\d+` = `([^`]+)`", text, re.M))
        roots |= {m for m in re.findall(r"\(file: (/[^)]+)/[^/]+/SKILL\.md\)", text)}
        inside = os.path.realpath(workspace)
        for r in sorted(roots):
            if not r.endswith("/.system") and not os.path.realpath(r).startswith(inside):
                out.append(f"skills from {r}")
        if plugin and not any(os.path.realpath(r).startswith(inside) for r in roots):
            out.append("the variant's plugin was NOT loaded")
        for d in re.findall(r"AGENTS\.md instructions for ([^\n<]+)", text):
            if not os.path.realpath(d.strip()).startswith(inside):
                out.append(f"AGENTS.md of {d.strip()}")
        mcp = sorted(set(re.findall(r'"name": "(mcp__\w+)"', text)))
        return out + ([f"MCP tools {', '.join(mcp[:3])}"] if mcp else [])

    @staticmethod
    def result(rec, code):
        facts, done = {"cost_cli": None}, False
        for e in lines(os.path.join(rec, "stream.jsonl")):
            if e.get("type") == "turn.completed":
                done = True
                facts.pop("error", None)
            if str(e.get("type")).startswith("item.") and (e.get("item") or {}).get("type") != "error":
                facts.pop("error", None)  # it went on after the error
            if e.get("type") in ("turn.failed", "error"):
                facts["error"] = json.dumps(e.get("error") or e.get("message"))[:300]
        if not done:
            facts.setdefault("error", " ".join(read_text(os.path.join(rec, "stderr.log"))[-300:].split()) or "the turn never completed")
        return read_text(os.path.join(rec, "last.md")), facts

    @staticmethod
    def transcripts(env, sid, workspace, since, target):
        store = env.get("CODEX_HOME") or os.path.join(env["HOME"], ".codex")
        main = None
        for path in sorted(glob.glob(os.path.join(store, "sessions", "*", "*", "*", "rollout-*.jsonl"))):
            if os.path.getmtime(path) < since - 5:
                continue
            with open(path, encoding="utf-8", errors="replace") as f:
                try:
                    head = json.loads(f.readline()).get("payload", {})
                except ValueError:
                    continue
            if os.path.realpath(head.get("cwd") or "/") != os.path.realpath(workspace):
                continue
            shutil.copy2(path, target)
            if not head.get("parent_thread_id") and main is None:
                main = os.path.join(target, os.path.basename(path))
        return main


TOOLS = {"claude": Claude, "codex": Codex}


def adapter(agent, name):
    tool = agent.get("tool", name)
    if tool not in TOOLS:
        raise TrialError(f"agent '{name}': tool must be one of {', '.join(TOOLS)}")
    if not agent.get("model"):
        raise TrialError(f"agent '{name}' has no model in trial.json; a run never uses a silent default")
    return TOOLS[tool]
