#!/usr/bin/env python3
"""Tests of the trial tools with stand-in agents: no model is called, nothing outside a temp folder is written.
Run: python3 test_trial.py"""
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(0, HERE)
from triallib import agents, base, jobs, proc, runner  # noqa: E402

# The stand-in for both CLIs. The prompt is a list of steps, one per line.
FAKE = r'''#!/usr/bin/env python3
import json, os, subprocess, sys, time
args = sys.argv[1:]
if args == ["--version"]:
    print("9.9.9 (fake)"); sys.exit()
codex = args[0] == "exec"
opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
def out(**e): print(json.dumps(e), flush=True)
mode = os.environ.get("FAKE_MODE", "")
plugin = opt("--plugin-dir")
if not codex:
    plugins = [{"name": "p", "path": plugin}] if plugin and mode != "noplugin" else []
    out(type="system", subtype="init", skills=["builtin"], agents=["Plan"], plugins=plugins, mcp_servers=[{"name": "mail"}] if mode == "mcp" else [])
given = sys.stdin.read()
if given == "/context":
    if mode == "hookwrites": open("hook.txt", "w").write("x")
    out(type="assistant", context_usage={"skills": [{"name": "mine", "source": "userSettings"}] if mode == "leak" else [], "agents": [], "mcp_tools": [],
        "memory_files": [{"path": "/elsewhere/CLAUDE.md"}] if mode == "memory" else []})
    sys.exit()
late, error, code = 0, None, 0
for step in given.splitlines():
    word, _, rest = step.partition(" ")
    if word == "write":
        name, _, text = rest.partition(" "); open(name, "a").write(text + "\n")
    elif word == "sleep": time.sleep(float(rest))
    elif word == "sh": subprocess.run(["bash", "-c", rest])
    elif word == "late": late = 1
    elif word == "stall": out(type="error", message="Reconnecting... waiting for network"); time.sleep(30)
    elif word == "fail": error = rest; code = 1
    elif word == "env": open("env.json", "w").write(json.dumps(dict(os.environ)))
text = json.dumps({"late": late, "note": os.environ.get("FAKE_NOTE", "")})
if codex:
    ws = opt("-C"); home = os.path.join(os.environ["CODEX_HOME"], "sessions", "2026", "01", "01"); os.makedirs(home, exist_ok=True)
    roots = "- `r0` = `/x/skills/.system`\n- `r1` = `" + ws + "/.agents/skills`" + ("\n- `r2` = `/home/me/skills`" if mode == "leak" else "")
    with open(os.path.join(home, "rollout-%d.jsonl" % os.getpid()), "w") as f:
        f.write(json.dumps({"payload": {"cwd": ws, "id": "1"}}) + "\n" + json.dumps({"payload": {"text": roots}}) + "\n" + text + "\n")
    open(opt("-o"), "w").write("done by codex with gpt-6.1-terra")
    out(type="turn.failed", error={"message": error}) if error else out(type="turn.completed", usage={})
else:
    home = os.path.join(os.environ["CLAUDE_CONFIG_DIR"], "projects", "p"); os.makedirs(home, exist_ok=True)
    open(os.path.join(home, opt("--session-id") + ".jsonl"), "w").write(text + "\n")
    out(type="result", subtype="success", is_error=bool(error), result=error or "done by claude in " + os.getcwd(), total_cost_usd=0.5, permission_denials=[])
sys.exit(code)
'''
ROSETTIFY = r'''#!/usr/bin/env python3
import json, sys
late = json.loads(open(sys.argv[4]).read().splitlines()[-1])["late"]
c = ["model", "from_context", "input", "cache_read", "cache_write", "of_which_1h", "output"]
rows = [["big-model", 0, 1000000, 0, 0, 0, 0], ["big-model", 100000, 1000000, 0, 0, 0, 0]]
print(json.dumps({"sessions": {"total": 1, "cols": ["late_subagents", "threads", "tool_calls", "failed", "models"], "rows": [[late, late + 1, 3, 0, "big-model"]]},
                  "token_classes": {"total": 2, "cols": c, "rows": rows}}))
'''


def alive(pid):
    row = proc.processes().get(pid)
    return row is not None


class Case(unittest.TestCase):
    def setUp(self):
        # outside the usual temp folder: the tools compare that one before and after a run
        self.top = os.path.realpath(tempfile.mkdtemp(prefix="tt", dir=os.environ.get("TRIAL_TEST_DIR")))
        self.root = os.path.join(self.top, "my-eval")
        self.bin = os.path.join(self.top, "bin")
        for d in (self.root, self.bin, self.at("tasks"), self.at("seeds/app/sub")):
            os.makedirs(d)
        for name, text in (("claude", FAKE), ("codex", FAKE), ("rosettify", ROSETTIFY)):
            self.put(os.path.join(self.bin, name), text)
            os.chmod(os.path.join(self.bin, name), 0o755)
        self.put(self.at("seeds/app/a.txt"), "one\n")
        self.put(self.at("seeds/app/.gitignore"), "*.log\n")
        self.put(self.at("seeds/app/kept.log"), "tracked although ignored\n")
        self.sh("git init -q && git add -A && git add -f kept.log && git -c user.name=t -c user.email=t@t commit -qm x", self.at("seeds/app"))
        os.makedirs(os.path.join(self.top, "plug", ".claude-plugin"))
        self.put(os.path.join(self.top, "plug", ".claude-plugin", "plugin.json"), '{"name": "p"}')
        os.makedirs(os.path.join(self.top, "cplug", ".agents", "skills"))
        self.put(os.path.join(self.top, "cplug", ".agents", "skills", "s.md"), "x")
        self.cfg = {"runs_dir": os.path.join(self.top, "work"), "permissions": "restricted", "rosettify": os.path.join(self.bin, "rosettify"),
                    "agents": {"claude": {"tool": "claude", "bin": os.path.join(self.bin, "claude"), "model": "big-model",
                                          "env": {"CLAUDE_CONFIG_DIR": os.path.join(self.top, "store")}},
                               "codex": {"tool": "codex", "bin": os.path.join(self.bin, "codex"), "model": "big-model",
                                         "env": {"CODEX_HOME": os.path.join(self.top, "store")}}},
                    "tasks": {}, "variants": {"A": {}, "B": {"prefix": "write b.txt b\n"}}}
        self.task("t", "write a.txt two")

    def tearDown(self):
        self.trial("stop", "--now")
        subprocess.run(["chmod", "-R", "u+rwx", self.top])
        shutil.rmtree(self.top, ignore_errors=True)

    def at(self, *p):
        return os.path.join(self.root, *p)

    def put(self, path, text):
        with open(path, "w") as f:
            f.write(text)

    def sh(self, cmd, cwd=None):
        subprocess.run(["bash", "-c", cmd], cwd=cwd, check=True)

    def task(self, name, steps, **more):
        self.put(self.at("tasks", name + ".txt"), steps + "\n")
        self.cfg["tasks"][name] = {"seed": "seeds/app", "prompt": f"tasks/{name}.txt", "timeout_s": 60, **more}
        self.save()

    def save(self):
        self.put(self.at("trial.json"), json.dumps(self.cfg))

    def command(self, *args):
        return [sys.executable, os.path.join(HERE, "trial.py"), "--root", self.root, *args]

    def trial(self, *args, ok=None):
        r = subprocess.run(self.command(*args), capture_output=True, text=True, stdin=subprocess.DEVNULL)
        if ok is not None:
            self.assertEqual(r.returncode == 0, ok, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def one(self, task="t", variant="A", agent="claude", ok=None):
        text = self.trial("run", "--variant", variant, "--task", task, "--agent", agent, ok=ok)
        ids = sorted(os.listdir(self.at("runs")))
        return (base.read_json(self.at("runs", ids[-1], "meta.json")) if ids else None), text


class Runs(Case):
    def test_clean_run_on_both_tools(self):
        for agent in ("claude", "codex"):
            m, text = self.one(agent=agent, ok=True)
            self.assertEqual(m["status"], "ok", text)
            self.assertEqual(m["files"], {"a.txt": [1, 0]})
            self.assertEqual(len(text.strip().splitlines()), 1)
        self.assertEqual(base.read_text(self.at("seeds/app/a.txt")), "one\n")

    def test_environment_is_clean_and_neutral(self):
        self.task("e", "env", env={"PORT": "{port3}"})
        os.environ["SECRET_OF_CALLER"] = "x"
        self.addCleanup(os.environ.pop, "SECRET_OF_CALLER")
        m, _ = self.one("e", ok=True)
        env = base.read_json(os.path.join(m["workspace"], "env.json"))
        self.assertNotIn("SECRET_OF_CALLER", env)
        self.assertEqual(int(env["PORT"]), m["ports"] + 3)
        self.assertTrue(env["TMPDIR"].startswith(m["slot"]))
        self.assertNotIn(self.root, json.dumps(env))
        self.assertNotIn("eval", m["workspace"][len(self.top):])

    def test_neighbours_cannot_be_listed(self):
        m, _ = self.one(ok=True)
        with self.assertRaises(PermissionError):
            os.listdir(os.path.dirname(m["slot"]))

    def test_telling_or_leaking_folders_are_refused(self):
        self.cfg["runs_dir"] = os.path.join(self.top, "my-evals")
        self.save()
        self.assertIn("tells the agent it is a test", self.one()[1])
        self.cfg["runs_dir"] = os.path.join(self.top, "work")
        self.save()
        self.put(os.path.join(self.top, "AGENTS.md"), "x")
        self.assertIn("would be seen by every run", self.one()[1])

    def test_no_default_for_permissions(self):
        self.cfg["permissions"] = None
        self.save()
        self.assertIn('set "permissions"', self.one()[1])

    def test_late_subagent_is_never_ok(self):
        self.task("l", "late")
        for agent in ("claude", "codex"):
            self.assertEqual(self.one("l", agent=agent, ok=False)[0]["status"], "incomplete")

    def test_unchecked_is_never_ok(self):
        self.cfg["rosettify"] = "false"
        self.save()
        self.assertEqual(self.one(ok=False)[0]["status"], "unverified")
        self.cfg["rosettify"] = os.path.join(self.bin, "rosettify")
        self.save()
        self.assertIn("r001 A t claude ok", self.trial("recheck", "r001", ok=True))

    def test_timeout_and_errors(self):
        self.task("s", "sleep 30", timeout_s=2)
        self.assertEqual(self.one("s")[0]["status"], "timeout")
        self.task("n", "stall", timeout_s=2)
        self.assertEqual(self.one("n", agent="codex")[0]["status"], "void")
        self.task("f", "fail You have hit your limit")
        self.assertEqual(self.one("f")[0]["status"], "void")
        self.task("g", "fail strange thing")
        self.assertEqual(self.one("g")[0]["status"], "crashed")

    def test_foreign_things_void_the_run_before_it_is_paid(self):
        for mode in ("leak", "memory", "mcp"):
            self.cfg["agents"]["claude"]["env"]["FAKE_MODE"] = mode
            self.save()
            m, text = self.one()
            self.assertEqual(m["status"], "void", text)
            self.assertIn("nothing paid", m["why"])
            self.assertFalse(os.path.exists(self.at("runs", m["run"], "stream.jsonl")))
        self.cfg["agents"]["codex"]["env"]["FAKE_MODE"] = "leak"
        self.save()
        self.assertIn("skills from /home/me/skills", self.one(agent="codex")[0]["why"])

    def test_plugin_is_frozen_and_must_load(self):
        self.trial("variant", "add", "P", "--plugin", os.path.join(self.top, "plug"), "--tool", "claude", ok=True)
        self.trial("variant", "add", "P", "--plugin", os.path.join(self.top, "cplug"), "--tool", "codex", ok=True)
        self.cfg = base.read_json(self.at("trial.json"))
        for agent in ("claude", "codex"):
            m, text = self.one(variant="P", agent=agent, ok=True)
            self.assertEqual(list(m["files"]), ["a.txt"])
        self.cfg["variants"]["Q"] = {"build": "P", "env": {"FAKE_MODE": "noplugin"}}
        self.save()
        self.assertIn("NOT loaded", self.one(variant="Q")[0]["why"])
        self.put(self.at("builds/P/claude/new.md"), "edited later")
        self.assertIn("changed after it was frozen", self.one(variant="P")[1])

    def test_agent_that_sees_the_experiment_is_void(self):
        self.cfg["agents"]["claude"]["env"]["FAKE_NOTE"] = self.root
        self.save()
        self.assertIn("saw the path", self.one()[0]["why"])

    def test_a_name_means_one_thing(self):
        self.one(ok=True)
        self.task("t", "write a.txt three")
        self.assertIn("changed since r001", self.one()[1])
        self.task("t", "write a.txt two")
        self.put(self.at("seeds/app/a.txt"), "other seed\n")
        self.assertIn("seed of 't' changed", self.one()[1])

    def test_budget(self):
        self.cfg["max_runs"] = 1
        self.save()
        self.one(ok=True)
        self.assertIn("budget used", self.one()[1])

    def test_preflight_leaves_no_trace(self):
        self.cfg["agents"]["claude"]["env"]["FAKE_MODE"] = "hookwrites"
        self.save()
        m, _ = self.one(ok=True)
        self.assertEqual(list(m["files"]), ["a.txt"])

    def test_diff_has_commits_new_repositories_and_tracked_ignored_files(self):
        self.task("d", "write kept.log more\nwrite sub/new.txt n\nsh git -c user.name=a -c user.email=a@a commit -qam work\n"
                       "sh mkdir inner && cd inner && git init -q && echo z > z.txt\nwrite junk.log no")
        m, text = self.one("d", ok=True)
        self.assertEqual(sorted(m["files"]), ["inner/z.txt", "kept.log", "sub/new.txt"], text)

    def test_several_repositories_without_a_root_repository(self):
        multi = self.at("seeds/multi")
        os.makedirs(multi + "/plain")
        self.put(multi + "/plain/p.txt", "p\n")
        shutil.copytree(self.at("seeds/app"), multi + "/r1")
        self.task("m", "write r1/a.txt x\nwrite plain/p.txt x\nwrite top.txt x", seed="seeds/multi", workspace="shop")
        m, _ = self.one("m", ok=True)
        self.assertEqual(sorted(m["files"]), ["plain/p.txt", "r1/a.txt", "top.txt"])

    def test_setup_teardown_and_relocate(self):
        self.put(self.at("seeds/app/tool.sh"), "#!" + self.at("seeds/app") + "/bin/x\n")
        self.task("u", "sh test -f ../db && echo ready > got.txt", setup="touch {slot}/db", teardown="rm {slot}/db", relocate=["*.sh"])
        m, _ = self.one("u", ok=True)
        self.assertEqual(list(m["files"]), ["got.txt"])
        self.assertFalse(os.path.exists(m["slot"] + "/db"))
        self.assertIn(m["workspace"], base.read_text(m["workspace"] + "/tool.sh"))


class Processes(Case):
    def test_only_own_processes_are_stopped(self):
        """Detached and orphaned servers go; a person's shell that names the run and works in its folder stays."""
        self.task("p", "sh (nohup sleep 301 >/dev/null 2>&1 &)\nsh python3 -c 'import os,time; os.fork() and os._exit(0); os.setsid(); "
                       "os.fork() and os._exit(0); time.sleep(302)'\nsh pwd > {}/where\nsleep 4".format(self.top))
        run = subprocess.Popen(self.command("run", "--variant", "A", "--task", "p", "--agent", "claude"), stdout=subprocess.PIPE, text=True)
        while not base.read_text(self.top + "/where"):
            time.sleep(0.1)
        ws = base.read_text(self.top + "/where").strip()
        token = os.path.basename(os.path.dirname(ws))
        mine = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(303)", ws, f"{proc.MARK}={token}"], cwd=ws)
        self.addCleanup(mine.wait)
        self.addCleanup(mine.kill)
        time.sleep(1)
        mid = [r[3] for r in proc.processes().values()]
        self.assertTrue(any(c == "sleep 301" for c in mid) and any(c.endswith("time.sleep(302)") for c in mid))
        out = run.communicate()[0]
        self.assertIn("leftover processes stopped", out)
        after = [r[3] for r in proc.processes().values()]
        self.assertFalse([c for c in after if c == "sleep 301" or c.endswith("time.sleep(302)")])
        self.assertIsNone(mine.poll())

    def test_killed_tool_is_repaired(self):
        self.task("k", "sh (nohup sleep 304 >/dev/null 2>&1 &)\nsleep 60")
        run = subprocess.Popen(self.command("run", "--variant", "A", "--task", "k", "--agent", "claude"), stdout=subprocess.DEVNULL)
        while not any(r[3].startswith("sleep 304") for r in proc.processes().values()):
            time.sleep(0.2)
        time.sleep(1.5)
        run.kill()
        run.wait()
        self.assertIn("the tool was killed", self.trial("stop"))
        self.assertFalse([1 for r in proc.processes().values() if r[3].startswith("sleep 304")])
        self.assertEqual(base.read_json(self.at("runs/r001/meta.json"))["status"], "stopped")

    def test_reused_process_id_is_not_hit(self):
        p = subprocess.Popen(["sleep", "305"])
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        rec = os.path.join(self.top, "rec.json")
        base.write_json(rec, {"token": "zzz", "seen": {str(p.pid): ["Mon Jan 1 00:00:00 2001", "sleep"]}})
        proc.recover(rec)
        self.assertIsNone(p.poll())


class Queue(Case):
    SCORE = "echo S1 PASS yes; echo S2 MANUAL look; echo S3 FAIL no; date +%s.%N >> {}"

    def spans(self):
        return [(base.read_json(self.at("runs", r, "meta.json"))) for r in sorted(os.listdir(self.at("runs")))]

    def test_queue_shows_the_last_sign_of_life(self):
        self.task("t", "true")
        for run, age in (("r001", 5), ("r002", 5000), ("r003", None)):
            os.makedirs(self.at("runs", run))
            base.write_json(self.at("runs", run, "meta.json"), {"run": run, "variant": "A", "task": "t", "agent": "claude", "status": "running"})
            if age is not None:
                log = self.at("runs", run, "stream.jsonl")
                open(log, "w").close()
                os.utime(log, (time.time() - age,) * 2)
        text = self.trial("queue", ok=True)
        self.assertRegex(text, r"r001 A t: last line in its log \d+ s ago\n")
        self.assertRegex(text, r"r002 A t: last line in its log 50\d\d s ago; QUIET for long: look at it with: show r002")
        self.assertRegex(text, r"r003 A t: is being prepared, no log yet")

    def test_queue_runs_scores_and_waits(self):
        self.task("t", "sh date +%s > start; sleep 1; date +%s > end", score="cat start end > $OUT/span; date +%s > $OUT/at; sleep 1; date +%s >> $OUT/at; "
                  "echo S1 PASS yes")
        shutil.copytree(self.at("seeds/app"), self.at("seeds/two"))
        self.task("u", "sh date +%s > start; sleep 1; date +%s > end", seed="seeds/two", score=self.cfg["tasks"]["t"]["score"])
        self.trial("queue", "--variant", "A,B", "--task", "t,u", "--agent", "claude", "--score", ok=True)
        self.trial("work", "--detach", "--parallel", "2", ok=True)
        text, calls = "", 0
        while "queue finished" not in text:
            text += self.trial("wait")
            calls += 1
            self.assertLess(calls, 12)
        self.assertEqual(len(re.findall(r"^r\d+ [AB] [tu] claude ok", text, re.M)), 4, text)
        self.assertEqual(len(re.findall(r"^r\d+ score done PASS=1", text, re.M)), 4, text)
        spans, scores, seeds = [], [], {}
        for m in self.spans():
            a, b = map(int, base.read_text(self.at("scores", m["run"], "span")).split())
            spans.append((a, b))
            seeds.setdefault(m["task"], []).append((a, b))
            scores.append(tuple(map(int, base.read_text(self.at("scores", m["run"], "at")).split())))
        cross = lambda x, y: x[0] < y[1] and y[0] < x[1]
        self.assertFalse([1 for s in scores for r in spans if cross(s, r)], "a scoring overlapped a run")
        for x, y in seeds.values():
            self.assertFalse(cross(x, y), "two runs of one seed overlapped")

    def test_manual_scoring_waits_for_a_timed_run(self):
        self.task("t", "write a.txt x", score="echo S1 PASS")
        self.one(ok=True)
        self.task("w", "sleep 4", seed="seeds/app")
        run = subprocess.Popen(self.command("run", "--variant", "A", "--task", "w", "--agent", "claude"), stdout=subprocess.DEVNULL)
        while not os.path.exists(self.at("runs/r002/stream.jsonl")):
            time.sleep(0.1)
        text = self.trial("score", "r001", ok=True)
        self.assertIn("waiting: a timed run is active", text)
        self.assertEqual(base.read_json(self.at("runs/r002/meta.json"))["status"], "ok")
        run.wait()

    def test_pause_after_two_useless_runs(self):
        self.task("t", "fail not logged in")
        self.trial("queue", "--variant", "A", "--task", "t", "--agent", "claude", "--repeat", "5", ok=True)
        self.assertIn("PAUSED", self.trial("work", ok=False))
        self.assertEqual(len(os.listdir(self.at("runs"))), 2)
        self.assertIn("no worker is running, 3 jobs wait", self.trial("wait"))

    def test_port_free(self):
        with socket.socket() as server:
            server.bind(("127.0.0.1", 0))
            port = server.getsockname()[1]
            server.listen()
            self.assertFalse(base.port_free(port))
        self.assertTrue(base.port_free(port))

    def test_dead_worker_is_reported_and_continued(self):
        self.task("t", "sleep 2")
        self.trial("queue", "--variant", "A", "--task", "t", "--agent", "claude", "--repeat", "2", ok=True)
        self.trial("work", "--detach", ok=True)
        while not os.path.exists(self.at("runs/r001/stream.jsonl")):
            time.sleep(0.1)
        os.kill(int(base.read_text(self.at("state/worker.lock"))), signal.SIGKILL)
        self.assertIn("no worker is running, 1 jobs wait", self.trial("wait"))
        while base.read_json(self.at("runs/r001/meta.json"))["status"] == "running":
            time.sleep(0.2)
        text = self.trial("work", ok=True)
        self.assertIn("r002 A t claude ok", text)

    def test_stop_now(self):
        self.task("t", "sh sleep 306")
        self.trial("queue", "--variant", "A", "--task", "t", "--agent", "claude", "--repeat", "2", ok=True)
        self.trial("work", "--detach", ok=True)
        while not any(r[3].startswith("sleep 306") for r in proc.processes().values()):
            time.sleep(0.2)
        self.assertIn("stopped", self.trial("stop", "--now"))
        self.assertFalse([1 for r in proc.processes().values() if r[3].startswith("sleep 306")])
        self.assertEqual(base.read_json(self.at("runs/r001/meta.json"))["status"], "stopped")

    def test_wrong_name_is_refused_when_queued(self):
        self.assertIn("unknown variant 'X'", self.trial("queue", "--variant", "X", "--task", "t", "--agent", "claude", ok=False))


class Results(Case):
    def test_scores_packets_grades_table(self):
        self.task("t", "write a.txt two\nwrite AGENTS.md note", score="touch $WORKSPACE/dirt; echo S1 PASS yes; echo S2 MANUAL by claude; echo S3 FAIL no")
        for v in ("A", "B", "A"):
            self.one(variant=v, ok=True)
        self.assertIn("score it first", self.trial("packet", "r001", ok=False))
        self.trial("score", "r001", "r002", ok=True)
        self.trial("score", "r001", ok=True)
        self.assertFalse(os.path.exists(base.read_json(self.at("runs/r001/meta.json"))["workspace"] + "/dirt"))
        for line in self.trial("packet", "r001", "r002", ok=True).splitlines():
            token, prompt = line.split()[:2]
            folder = os.path.dirname(prompt)
            text = "".join(base.read_text(os.path.join(folder, n)) for n in os.listdir(folder))
            self.assertNotRegex(text, r"(?i)claude|\br00\d|my-eval/runs")
            self.assertNotIn("AGENTS.md", base.read_text(folder + "/diff.patch"))
            self.assertIn("AGENTS.md", base.read_text(folder + "/process.patch"))
            items = [{"id": "S1", "verdict": "PASS"}, {"id": "S2", "verdict": "PASS"}, {"id": "S3", "verdict": "FAIL"}]
            grade = {"items": items, "defects": [{"severity": "major"}], "false_claims": []}
            for broken, why in ((json.dumps(grade)[:-30], "not a complete grade"), (json.dumps(dict(grade, items=items[::2])), "items missing: S2"),
                                (json.dumps(dict(grade, items=items[:2] + [{"id": "S3", "verdict": "PASS"}])), "scripted verdicts changed")):
                self.put(folder + "/grade.json", broken)
                self.assertIn(why, self.trial("grades", token, ok=False))
            # a scripted item may be left out: its verdict is filled in
            self.put(folder + "/grade.json", "Here it is:\n```json\n" + json.dumps(dict(grade, items=items[:2])) + "\n```")
            self.trial("grades", token, ok=True)
            self.assertEqual({"id": "S3", "verdict": "FAIL", "evidence": "script"}, base.read_json(self.at("grades", token + ".json"))["items"][2])
        table = self.trial("table", "--base", "A", ok=True)
        self.assertRegex(table, r"\| r001 \| A \| t \| claude \| ok \| 0.500 .*\| 2/3 \| S3 \| 0/1/0 \|")
        self.assertIn("| t | claude | A | 2/2 |", table)
        self.assertIn("not scored: r003", table)

    def test_broken_scorer_is_never_a_pass(self):
        self.task("t", "write a.txt x", score="echo S1 PASS; exit 3")
        self.one(ok=True)
        self.assertIn("BROKEN", self.trial("score", "r001", ok=False))
        self.assertIn("score broken", self.trial("table"))

    def test_prices_with_steps(self):
        price = {"input": 1, "cache_read": 0, "cache_write": 0, "output": 0}
        self.cfg["prices"] = {"big": [price, dict(price, above=100000, input=5)]}
        self.save()
        self.assertEqual(self.one(agent="codex", ok=True)[0]["cost"], 6)

    def test_clean_removes_only_workspaces(self):
        m, _ = self.one(ok=True)
        self.trial("clean", "--all", ok=True)
        self.assertFalse(os.path.exists(m["slot"]))
        self.assertTrue(os.path.exists(self.at("runs/r001/diff.patch")))


class Variants(Case):
    def setUp(self):
        super().setUp()
        repo = os.path.join(self.top, "repo")
        os.makedirs(repo + "/text")
        os.makedirs(repo + "/shipped")
        self.put(repo + "/text/rule.md", "be good\n")
        self.gen = os.path.join(self.top, "gen.sh")
        self.put(self.gen, 'mkdir -p "$2/p/.claude-plugin"; echo \'{"name":"p"}\' > "$2/p/.claude-plugin/plugin.json"; cp "$1/text/rule.md" "$2/p/"\n')
        self.sh(f"bash {self.gen} . shipped && git init -q && git add -A && git -c user.name=t -c user.email=t@t commit -qm x", repo)
        self.cfg["build"] = {"repo": repo, "base_ref": "HEAD", "command": f"bash {self.gen} {{tree}} {{out}}", "shipped": "shipped", "products": {"claude": "p"}}
        self.save()

    def test_build_patch_and_run(self):
        self.trial("variant", "new", "V1", ok=True)
        self.assertIn("IDENTICAL to the base", self.trial("variant", "build", "V1", ok=True))
        self.trial("variant", "new", "V2", "--from", "V1", ok=True)
        self.put(self.at("variants/V2/text/rule.md"), "be better\n")
        self.put(self.at("variants/V2/text/new.md"), "new\n")
        self.assertIn("1 files differ", self.trial("variant", "build", "V2", ok=True))
        self.assertIn("exists and is frozen", self.trial("variant", "build", "V2", ok=False))
        self.trial("variant", "patch", "V2", "-o", self.top + "/v2.patch", ok=True)
        self.trial("variant", "new", "V3", "--patch", self.top + "/v2.patch", ok=True)
        self.assertEqual(base.read_text(self.at("variants/V3/text/new.md")), "new\n")
        self.cfg = base.read_json(self.at("trial.json"))
        self.assertEqual(self.one(variant="V2", ok=True)[0]["status"], "ok")

    def test_stale_generator_is_refused(self):
        self.trial("variant", "new", "V1", ok=True)
        self.put(self.gen, base.read_text(self.gen) + 'echo old-model >> "$2/p/rule.md"\n')
        self.assertIn("not the one that made the shipped", self.trial("variant", "build", "V1", ok=False))
        self.assertFalse(os.path.exists(self.at("builds/V1")))

    def test_moving_generator_version_is_refused(self):
        self.cfg["build"]["command"] = "npx -y gen@latest {tree} {out}"
        self.save()
        self.trial("variant", "new", "V1", ok=True)
        self.assertIn("exact generator version", self.trial("variant", "build", "V1", ok=False))


if __name__ == "__main__":
    unittest.main()
