#!/usr/bin/env python3
"""Run trials of coding agents: frozen variant -> clean isolated run -> score -> blind grade -> one table.

HOW IT GOES
  trial.py --root DIR init                       make an experiment folder with trial.json; fill it in
  trial.py variant new B1 [--from B0] [--patch F]  private copy of the instructions repository to edit
  trial.py variant build B1                      check the generator on the unchanged base, then build and freeze
  trial.py check                                 find problems before anything is paid
  trial.py queue --variant A,B1 --task t1 --agent claude --repeat 3 --score
  trial.py work --detach                         run the queue unattended
  trial.py wait                                  blocks; prints one line per job finished since the last call.
                                                 Start it as a background command: its end is your notice. Do not poll.
  trial.py packet r001 r002                      blind packets; give each prompt.md to a fresh agent
  trial.py grades                                accept the grades that are complete
  trial.py table [--base A]                      every run, then medians per variant
  trial.py show r001                             where the transcript, diff and workspace are
Details and examples: trial.py <command> --help. The settings: trial.py init --help.

WHAT A RUN STATUS MEANS
  ok          ended by itself, all subagents finished before main, nothing foreign loaded; all of it checked
  incomplete  main ended while a subagent was still working, or background work was cut
  timeout     stopped at timeout_s
  unverified  ended, but the check for late subagents could not be done; repair the setting "rosettify", then: recheck
  void        says nothing about the variant: rate limit, sign-in, foreign plugin, skill, MCP server or memory file,
              plugin not loaded, changed seed, or the agent saw the experiment folder. The reason is in the line
  crashed     the CLI failed        stopped  by request, or the tool was killed

WHAT IS GUARANTEED
  A timed run and a scoring never overlap, and two runs from the same seed never overlap (they could kill each
  other's servers or share files in /tmp), also between experiments that use the same runs_dir.
  Every run gets its own copy, TMPDIR, block of 20 free ports, and clean environment.
  Only processes that a run started are stopped: by descent and start time or by a mark in their environment,
  never by name, command line or folder.
  A variant name means one frozen build, prompt and setting for the whole experiment.
"""
import argparse
import json
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))

from triallib import agents, base, grade, jobs, runner, variant  # noqa: E402
from triallib.base import TrialError  # noqa: E402

SETTINGS = """Settings in trial.json (paths are relative to the experiment folder):

runs_dir      where agents work; must not exist yet. A neutral name: agents see it ("work", not "eval")
max_runs      run budget; more runs are refused. null = no limit
permissions   "bypass" or "restricted"; no default, a person decides (trial.py check explains)
agents        NAME: {tool: claude|codex, bin, model, effort, args: [more CLI options], env: {}}
              Several names may use one tool, for example two models.
tasks         NAME: {
  seed          pristine workspace, one repository or a folder of several; copied for every run, never used itself
  workspace     folder name the agent sees; default: name of the seed folder
  prompt        file or list of files, joined; the same text for all variants
  timeout_s, score_timeout_s
  env           more environment, for example {"SERVER_PORT": "{port0}"}
  setup         command before the clock starts, in the workspace: start a database, warm a cache
  teardown      command after the clock stops. setup and teardown also run around a scoring; $PHASE tells which
  score         command that prints one line per check: ID PASS|FAIL|MANUAL|INCONCLUSIVE evidence
                It starts in the workspace (a throw-away copy), for example: bash {root}/checks/score.sh
                It gets $WORKSPACE, $OUT (folder for its files), $SEED, $ROOT (this folder), $DIFF, $FINAL (last message), the task env.
                A scorer that fails or prints no verdict is reported as broken, never as a pass.
  scorer_files  files and folders of the scorer; the table warns when runs were scored with different versions
  relocate      patterns of files in which the seed's absolute path is replaced, for example "**/.venv/bin/*" }
variants      NAME: {build: frozen build or null, prefix: text before the task, or {"claude": ..., "codex": ...}, args, env}
build         repo, base_ref, command (an exact generator version), shipped (folder in the repository that a build of the
              unchanged base must equal; null = not checked), products {tool: folder the generator makes}
rosettify     command that starts rosettify, 3.5.0 or later; used for tokens and late subagents
prices        MODEL: {input, cache_read, cache_write, cache_write_1h, output} per million tokens, or a list of such with "above": N
              for prices that change with the context size. MODEL is a part of the model name. Claude runs show the CLI's own
              figure without prices; Codex runs show no cost without them.
mask          more words that would tell a grader the setup, for example the plugin's name
process_paths the author's own notes; kept out of the diff that is graded
pass_env      names of variables to pass from your environment, for example ["ANTHROPIC_API_KEY"]
Places in env, setup, teardown and score: {port0}..{port19} {slot} {workspace} {seed}; in score also {run} {root}
"""


def names(text):
    return [n for n in text.split(",") if n]


def cmd_init(a):
    root = os.path.realpath(os.path.expanduser(a.root or os.environ.get("TRIAL_ROOT") or "."))
    path = os.path.join(root, base.CONFIG)
    if os.path.exists(path):
        raise TrialError(f"{path} exists")
    os.makedirs(os.path.join(root, "tasks"), exist_ok=True)
    base.write_json(path, base.TEMPLATE)
    print(f"fill in {path}; the settings are explained in: trial.py init --help")


def cmd_variant(exp, a):
    if a.action == "new":
        variant.new(exp, a.name, a.source, a.patch)
    elif a.action == "build":
        variant.build(exp, a.name)
    elif a.action == "add":
        if not (a.plugin and a.tool):
            raise TrialError("variant add needs --plugin DIR and --tool claude|codex")
        variant.add(exp, a.name, a.tool, a.plugin)
    else:
        text = variant.patch_text(exp, a.name)
        if a.out:
            with open(a.out, "w", encoding="utf-8", errors="surrogateescape") as f:
                f.write(text)
            print(f"{a.out}: {text.count('diff --git ')} files")
        else:
            sys.stdout.write(text)


def cmd_check(exp, a):
    problems, said = [], set()

    def test(what, f):
        try:
            r = f()
            print(f"ok       {what}{': ' + r if isinstance(r, str) else ''}")
        except (TrialError, KeyError, OSError) as e:
            problems.append(what)
            text = f"missing setting {e}" if isinstance(e, KeyError) else str(e)
            print(f"PROBLEM  {what}: {'the same' if text in said else text}")
            said.add(text)

    def runs_dir():
        bad = exp.path_problems()
        if bad:
            raise TrialError("; ".join(bad))
        exp.prepare_runs_dir()
        return exp.runs_dir

    test("runs_dir", runs_dir)
    rosettify = base.words(exp.cfg["rosettify"]) + ["transcript", "--help"]

    def stats():
        r = base.subprocess.run(rosettify, capture_output=True, text=True)
        if r.returncode or "late_subagents" not in r.stdout and '"stats"' not in r.stdout:
            raise TrialError("this rosettify has no `transcript stats`; every run would end as unverified")
    test("rosettify", stats)
    for v in exp.cfg["variants"]:
        for t, task in exp.cfg["tasks"].items():
            for g in exp.cfg["agents"]:
                build = exp.cfg["variants"][v].get("build")
                made = (base.read_json(exp.at("builds", build, "manifest.json")) or {"products": {}})["products"] if build else None
                if made and exp.cfg["agents"][g].get("tool", g) not in made:
                    continue
                spec = {"variant": v, "task": t, "agent": g}

                def one():
                    p = runner.plan(exp, spec)
                    runner.same_as_before(exp, spec, p["settings"])
                    if task.get("score"):
                        runner.scorer_hash(exp, task)
                    tell = runner.telling_words(p["prompt"])
                    return "the prompt has words that may tell the agent it is a test: " + ", ".join(tell) if tell else None
                test(f"{v} {t} {g}", one)
    print(f"{len(problems)} problems" if problems else "ready")
    return 1 if problems else 0


def specs(a):
    """Interleaved: each repeat goes through all variants, and starts with another one."""
    out, vs = [], names(a.variant)
    for i in range(a.repeat):
        for t in names(a.task):
            for g in names(a.agent):
                k = i % len(vs)
                out += [{"variant": v, "task": t, "agent": g} for v in vs[k:] + vs[:k]]
    return out


def cmd_queue(exp, a):
    if a.drop is not None:
        print(f"{jobs.drop(exp, names(a.drop))} jobs dropped")
    elif a.score_runs:
        jobs.add_scores(exp, names(a.score_runs))
    elif a.variant or a.task or a.agent:
        if not (a.variant and a.task and a.agent):
            raise TrialError("a run needs --variant, --task and --agent")
        jobs.add(exp, specs(a), a.score)
    rows = [j for j in jobs.load(exp) if j["state"] in ("waiting", "running") or a.all]
    for j in rows:
        print(j["id"], j["state"], jobs.name(j), j.get("run", ""), str(j.get("status", ""))[:100])
    for line in jobs.signs(exp):
        print("  ", line)
    print(f"{sum(j['state'] == 'waiting' for j in rows)} wait; worker {'is running' if jobs.worker_alive(exp) else 'is NOT running'}")


def cmd_show(exp, a):
    m = exp.meta(a.run)
    if a.json:
        return print(json.dumps(m, indent=1))
    print(runner.line_of(m))
    rec = exp.at("runs", a.run)
    print(f"transcript {m.get('transcript')}\nrecord     {rec} (diff.patch, last.md, prompt.txt, command.json, stream.jsonl, stderr.log)")
    print(f"workspace  {m.get('workspace')}{'' if os.path.isdir(m.get('workspace') or '') else ' (removed)'}\nscore      {exp.at('scores', a.run)}")
    print(f"load       {m.get('load_start')} at the start, {m.get('load_end')} at the end")
    if m.get("tmp_new"):
        print(f"new in the shared temp folder during the run (from any program): {' '.join(m['tmp_new'][:10])}")
    if m.get("transcript"):
        print(f"questions about the session: {' '.join(base.words(exp.cfg['rosettify']))} transcript stats {m['tool']} {m['transcript']}")


def cmd_table(exp, a):
    if a.base:
        exp.pick("variants", a.base)
    text = grade.table(exp, a.base)
    if a.out:
        base.write_text(a.out, text + "\n")
        print(a.out)
    else:
        print(text)


def cmd_clean(exp, a):
    runs = exp.run_ids() if a.all else a.runs
    if not runs:
        raise TrialError("name the runs, or --all")
    for r in runs:
        m = exp.meta(r)
        slot = os.path.realpath(m["slot"])
        if m["status"] == "running":
            print(f"{r} is running; kept")
        elif os.path.dirname(slot) == exp.runs_dir and os.path.isdir(slot):
            base.shutil.rmtree(slot)
            print(f"{r} workspace removed; its record is kept")


def cmd_one(exp, a):
    if a.dry_run:
        return runner.run_once(exp, {k: getattr(a, k) for k in ("variant", "task", "agent")}, dry=True)
    m = runner.run_once(exp, {k: getattr(a, k) for k in ("variant", "task", "agent")})
    return 0 if m["status"] == "ok" else 1


def parser():
    raw = argparse.RawDescriptionHelpFormatter
    p = argparse.ArgumentParser(prog="trial.py", description=__doc__, formatter_class=raw)
    p.add_argument("--root", help="experiment folder; default: $TRIAL_ROOT, or the folder above that holds trial.json")
    sub = p.add_subparsers(dest="cmd", required=True, metavar="command")

    def add(name, text, more="", f=None):
        s = sub.add_parser(name, help=text, description=text + ("\n\n" + more if more else ""), formatter_class=raw)
        s.set_defaults(f=f)
        return s

    add("init", "make trial.json with every setting", SETTINGS)
    s = add("variant", "make, build and freeze variants", """new    private working copy (variants/NAME) at the commit of build.base_ref, or with the changes of another variant or a patch
build  builds the UNCHANGED base first and compares it with what the repository ships; refuses when they differ, because
       then the generator is stale or of another version. The result is frozen: to change it, make a new variant
add    freeze a ready plugin folder instead of building one
patch  the change against the base, for the records or for `variant new --patch`""", cmd_variant)
    s.add_argument("action", choices=["new", "build", "add", "patch"])
    s.add_argument("name")
    s.add_argument("--from", dest="source", metavar="VARIANT", help="new: start from this variant's working copy")
    s.add_argument("--patch", metavar="FILE", help="new: apply this patch")
    s.add_argument("--plugin", metavar="DIR", help="add: the plugin folder")
    s.add_argument("--tool", choices=list(agents.TOOLS), help="add: the tool it is for")
    s.add_argument("-o", "--out", help="patch: write to this file")
    add("check", "check settings, builds, paths and tools; starts no agent", 'permissions: "bypass" lets the agent do anything on this machine '
        'as you. Use it only for tasks and copies\nyou trust, and only when a person allowed it. "restricted" allows edits in the workspace; '
        "allow more through\nagents.<name>.args. Denied calls are counted in the line of the run.", cmd_check)
    s = add("queue", "add runs and scorings, or show the queue", """Runs are interleaved: every repeat goes through all variants, each time starting with another one.
  queue --variant A,B1 --task t1,t2 --agent claude --repeat 3 --score
  queue --score-runs r001,r002     score (again)
  queue --drop j4,j5               take waiting jobs out ('' = all)
  queue                            show what waits and runs""", cmd_queue)
    for k in ("variant", "task", "agent"):
        s.add_argument(f"--{k}", help=f"one or more names of {k}s, with commas")
    s.add_argument("--repeat", type=int, default=1)
    s.add_argument("--score", action="store_true", help="score each run after it")
    s.add_argument("--score-runs", metavar="RUNS")
    s.add_argument("--drop", metavar="JOBS")
    s.add_argument("--all", action="store_true", help="show finished jobs too")
    s = add("work", "run the queue until it is empty", """Pauses after 2 runs in a row without a usable result, so that an expired sign-in does not eat the queue.
Without --detach it stays in the foreground and prints the line of each finished job.""", cmd_work)
    s.add_argument("--detach", action="store_true", help="run on after this command ends")
    s.add_argument("--parallel", type=int, default=1, help="timed runs at once, only from different seeds; more load means less exact times")
    s = add("wait", "block until jobs finished; print one line for each", """Prints only what finished since the last call, at once when there is something. Never waits for a queue that cannot
move: it says when no worker runs. Exit code: 0 news or all finished, 2 timeout, 3 no worker.""", cmd_wait)
    s.add_argument("--timeout", type=int, metavar="S", help="give up after S seconds with one line about what still runs")
    s = add("stop", "stop the worker after the active jobs", f=lambda exp, a: jobs.stop(exp, a.now))
    s.add_argument("--now", action="store_true", help="stop the active runs too, with everything they started")
    s = add("run", "one run in the foreground", "The same as a queued run. Exit code 0 only for status ok.", cmd_one)
    for k in ("variant", "task", "agent"):
        s.add_argument(f"--{k}", required=True)
    s.add_argument("--dry-run", action="store_true", help="show the command, the names of the environment and the prompt start; run nothing")
    s = add("recheck", "check unverified runs again after repairing the setting rosettify", f=lambda exp, a: [runner.recheck(exp, r) for r in a.runs] and 0)
    s.add_argument("runs", nargs="+")
    s = add("score", "score runs in the foreground", "Waits until no timed run is active. Works on a throw-away copy, so it can be repeated.",
            lambda exp, a: 0 if all([runner.score(exp, r) for r in a.runs]) else 1)
    s.add_argument("runs", nargs="+")
    s = add("packet", "make blind packets for graders", """One line per packet: its id and the prompt for the grader, in random order. Names of tools, models and folders are
masked in everything but the task. The key stays in grades/keys.json: do not give it, the run id or the table to a grader.
Own template: places {packet} {seed} {rubric} {task} {final}; the grader must write grade.json as in the default prompt.""",
            lambda exp, a: grade.packets(exp, a.runs, a.template, a.rubric, a.again))
    s.add_argument("runs", nargs="+")
    s.add_argument("--template", metavar="FILE")
    s.add_argument("--rubric", metavar="FILE", help="copied into every packet")
    s.add_argument("--again", action="store_true", help="another packet for a graded run, to measure how much graders differ")
    s = add("grades", "accept finished grades", "Refuses a grade that is cut off, misses an item, or turned a scripted PASS or FAIL.",
            lambda exp, a: grade.take(exp, a.packets))
    s.add_argument("packets", nargs="*", help="default: all without an accepted grade")
    s = add("table", "all results: one row per run, medians per variant", "Every run is listed, bad ones too. Medians come from status ok; the column "
            "`runs` shows ok / counted.", cmd_table)
    s.add_argument("--base", metavar="VARIANT", help="add cost and time relative to this variant")
    s.add_argument("-o", "--out", help="write to this file")
    s = add("show", "status and places of one run", f=cmd_show)
    s.add_argument("run")
    s.add_argument("--json", action="store_true")
    s = add("clean", "remove workspaces of finished runs; records stay", f=cmd_clean)
    s.add_argument("runs", nargs="*")
    s.add_argument("--all", action="store_true")
    s = sub.add_parser("_job")
    s.add_argument("id")
    s.set_defaults(f=lambda exp, a: jobs.do(exp, a.id))
    return p


def cmd_work(exp, a):
    return jobs.detach(exp, a.parallel) if a.detach else jobs.work(exp, a.parallel)


def cmd_wait(exp, a):
    return jobs.wait(exp, a.timeout)


def main():
    a = parser().parse_args()
    if a.cmd in ("run", "score", "work", "_job"):
        runner.on_signals()
    try:
        if a.cmd == "init":
            return cmd_init(a)
        return a.f(base.Experiment(base.find_root(a.root)), a)
    except TrialError as e:
        print(f"trial: {e}", file=sys.stderr)
        return 1
    except runner.Stopped:
        return 130
    except KeyboardInterrupt:
        return 130
    except BrokenPipeError:
        return 0


if __name__ == "__main__":
    sys.exit(main())
