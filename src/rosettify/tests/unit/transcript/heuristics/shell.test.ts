/** Shell heuristics. FR-TRNS-0081.AC1-AC3, FR-TRNS-0080.AC3, FR-TRNS-0039.AC1, FR-TRNS-0082.AC1. */
import { describe, it, expect } from "vitest";
import { countedShellOp, shellArtifacts as withVia, shellSourceOf } from "../../../../src/commands/transcript/heuristics/shell.js";
import type { Artifact } from "../../../../src/commands/transcript/types.js";
import { withRoles } from "../../../../src/commands/transcript/heuristics/artifacts.js";
import { sleepsInLoop, shellVerbOf } from "../../../../src/commands/transcript/dialects/claude-content.js";
import { Thread, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { claudeRunner } from "../dialects/claude-helpers.js";

const runC = claudeRunner();
const bash = (id: string, command: string) => toolUse(id, "Bash", { command });

const S = "shell-heuristic";
/** The artifacts without their `via` source (its own tests are below). */
const shellArtifacts = (cmd: string): Array<Omit<Artifact, "via">> => withVia(cmd).map(({ via: _via, ...a }) => a);
const f = (value: string, op: string) => ({ kind: "file", value, op, method: S });
const q = (value: string) => ({ kind: "query", value, op: "search", method: S });

describe("shellArtifacts", () => {
  it("0081.AC1 sed -n through a pipe is a read", () => {
    expect(shellArtifacts("sed -n 1,80p docs/A.md | head")).toEqual([f("docs/A.md", "read")]);
  });
  it("0081.AC2 append redirect is an append, a plain redirect a write", () => {
    expect(shellArtifacts("echo x >> out.log")).toEqual([f("out.log", "append")]);
    expect(shellArtifacts("echo x &>> out.log")).toEqual([f("out.log", "append")]);
    expect(shellArtifacts("echo x > out.log")).toEqual([f("out.log", "write")]);
    expect(shellArtifacts("echo x | tee -a t.log")).toEqual([f("t.log", "append")]);
    expect(shellArtifacts("echo x | tee t.log")).toEqual([f("t.log", "write")]);
  });
  it("0081 unresolved shell variables are not file paths; resolved paths stay", () => {
    expect(shellArtifacts('for f in a b; do cat "$f"; done')).toEqual([]);
    expect(shellArtifacts("ls $D && cat ${x}/notes.md > $OUT")).toEqual([]);
    expect(shellArtifacts("cat $D/a.md")).toEqual([]);
    expect(shellArtifacts("cat a.md > real.txt")).toEqual([f("real.txt", "write"), f("a.md", "read")]);
  });
  it("0081.AC3 git add records the subcommand and the path", () => {
    expect(shellArtifacts("git add src/a.ts")).toEqual([{ kind: "git", value: "git add", method: S }, { kind: "file", value: "src/a.ts", method: S }]);
  });
  it("0080.AC3 curl URL is recorded, nothing fetched", () => {
    expect(shellArtifacts("curl -s https://example.test/x?a=1 | jq .")).toEqual([{ kind: "url", value: "https://example.test/x?a=1", method: S }]);
  });
  it("0080.AC3 any verb with an http token records the URL; curl -o writes", () => {
    expect(shellArtifacts("echo see http://h.test/a.")).toEqual([{ kind: "url", value: "http://h.test/a", method: S }]);
    expect(shellArtifacts("curl -o out.bin https://h.test/z")).toEqual([f("out.bin", "write"), { kind: "url", value: "https://h.test/z", method: S }]);
    expect(shellArtifacts("wget -O - https://h.test/z")).toEqual([{ kind: "url", value: "https://h.test/z", method: S }]);
  });
  it("0039.AC1 heredoc write is reported and the body is skipped", () => {
    const body = Array.from({ length: 300 }, (_, i) => `word${i} > nothing.txt cat /etc/other`).join("\n");
    expect(shellArtifacts(`cat > out.txt <<'EOF'\n${body}\nEOF\nls dir`)).toEqual([f("out.txt", "write"), f("dir", "list")]);
    expect(shellArtifacts("cat <<-X > a.txt\n\tcat b\n\tX\n")).toEqual([f("a.txt", "write")]);
  });
  it("0082.AC1 cat of a skill file is a read; withRoles lists the skill as loaded", () => {
    const r = withRoles(shellArtifacts("cat skills/x/SKILL.md"));
    expect(r).toContainEqual({ kind: "skill", value: "x", op: "read", method: S });
    expect(r).toContainEqual(f("skills/x/SKILL.md", "read"));
  });

  describe("splitting and quoting", () => {
    it("splits at pipes, ;, &&, ||, &, newline", () => {
      expect(shellArtifacts("cat a; cat b && cat c || cat d | cat e & cat f\ncat g").map((a) => a.value)).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
    });
    it("a quoted > is not a redirect", () => {
      expect(shellArtifacts("echo 'a > b.txt' \"c >> d.txt\"")).toEqual([]);
    });
    it("redirect forms: fd, stderr, &>, noclobber; /dev/null and fd dups ignored; input redirect reads", () => {
      expect(shellArtifacts("make 2> err.log")).toEqual([f("err.log", "write")]);
      expect(shellArtifacts("run &> all.log")).toEqual([f("all.log", "write")]);
      expect(shellArtifacts("run >| force.txt")).toEqual([f("force.txt", "write")]);
      expect(shellArtifacts("run > /dev/null 2>&1")).toEqual([]);
      expect(shellArtifacts("sort < in.txt")).toEqual([f("in.txt", "read")]);
      expect(shellArtifacts("cat <<< 'x > y'")).toEqual([]);
    });
    it("unparseable yields [] with no throw", () => {
      expect(shellArtifacts("cat 'unclosed")).toEqual([]);
      expect(shellArtifacts('cat "unclosed > x')).toEqual([]);
      expect(shellArtifacts("echo $(cat a")).toEqual([]);
      expect(shellArtifacts("cat <<")).toEqual([]);
      expect(shellArtifacts("")).toEqual([]);
    });
    it("keeps relative paths as given, handles escapes, comments, continuation, substitution words", () => {
      expect(shellArtifacts("cat ../x/./a\\ b.md")).toEqual([f("../x/./a b.md", "read")]);
      expect(shellArtifacts("cat a # cat b")).toEqual([f("a", "read")]);
      expect(shellArtifacts("cat a \\\n b")).toEqual([f("a", "read"), f("b", "read")]);
      expect(shellArtifacts("cat `x` $(y z) c")).toContainEqual(f("c", "read"));
      expect(shellArtifacts("diff <(cat a) <(cat b)")).toEqual([]);
      expect(shellArtifacts('cat "a\\"b" "c\\d"').map((a) => a.value)).toEqual(['a"b', "c\\d"]);
    });
    it("env prefixes, wrappers and keywords are skipped; bash -c is parsed again", () => {
      expect(shellArtifacts("FOO=1 sudo -n cat a")).toEqual([f("a", "read")]);
      expect(shellArtifacts("if cat a; then cat b; fi")).toEqual([f("a", "read"), f("b", "read")]);
      expect(shellArtifacts("bash -lc 'cat a | tee b'")).toEqual([f("a", "read"), f("b", "write")]);
      expect(shellArtifacts("sh -c 'sh -c \"sh -c \\\"sh -c \\\\\\\"cat z\\\\\\\"\\\"\\\"\"'")).toEqual([]);
      expect(shellArtifacts("bash script.sh")).toEqual([]);
      expect(shellArtifacts("/usr/bin/cat a")).toEqual([f("a", "read")]);
    });
  });

  describe("verbs", () => {
    it("reads: head/tail option values are not paths; stdin dash ignored", () => {
      expect(shellArtifacts("head -n 5 a.txt; tail -c10 b.txt; nl -ba c.txt")).toEqual([f("a.txt", "read"), f("b.txt", "read"), f("c.txt", "read")]);
    });
    it("sed without -i reads; sed -i edits; macOS -i '' form; -e keeps all positionals as files", () => {
      expect(shellArtifacts("sed 's/a/b/' x.txt")).toEqual([f("x.txt", "read")]);
      expect(shellArtifacts("sed -i 's/a/b/' x.txt y.txt")).toEqual([f("x.txt", "edit"), f("y.txt", "edit")]);
      expect(shellArtifacts("sed -i '' 's/a/b/' x.txt")).toEqual([f("x.txt", "edit")]);
      expect(shellArtifacts("sed -i.bak -e 's/a/b/' x.txt")).toEqual([f("x.txt", "edit")]);
      expect(shellArtifacts("sed --in-place s/a/b/ x.txt")).toEqual([f("x.txt", "edit")]);
      expect(shellArtifacts("sed -n -e 1p z.txt")).toEqual([f("z.txt", "read")]);
      expect(shellArtifacts("awk '{print}' d.csv")).toEqual([f("d.csv", "read")]);
    });
    it("grep and rg: query plus paths; -e makes every positional a path; --files lists", () => {
      expect(shellArtifacts("grep -rn foo src tests")).toEqual([q("foo"), f("src", "search"), f("tests", "search")]);
      expect(shellArtifacts("rg -g '*.ts' -A 3 needle lib")).toEqual([q("needle"), f("lib", "search")]);
      expect(shellArtifacts("grep -e a -e b file.txt")).toEqual([q("a"), q("b"), f("file.txt", "search")]);
      expect(shellArtifacts("grep -f pats.txt file.txt")).toEqual([f("file.txt", "search")]);
      expect(shellArtifacts("rg --files src")).toEqual([f("src", "list")]);
      expect(shellArtifacts("grep foo")).toEqual([q("foo")]);
    });
    it("find and ls take path arguments", () => {
      expect(shellArtifacts("find . src -name '*.ts' -type f")).toEqual([f(".", "search"), f("src", "search")]);
      expect(shellArtifacts("find -name x")).toEqual([]);
      expect(shellArtifacts("ls -la dir other")).toEqual([f("dir", "list"), f("other", "list")]);
    });
    it("cp, mv, rm, mkdir, touch, tee", () => {
      expect(shellArtifacts("cp -r a b")).toEqual([f("a", "copy"), f("b", "create")]);
      expect(shellArtifacts("mv a b c/")).toEqual([f("a", "move"), f("b", "move"), f("c/", "create")]);
      expect(shellArtifacts("cp -t dest a b")).toEqual([f("a", "copy"), f("b", "copy"), f("dest", "create")]);
      expect(shellArtifacts("cp only")).toEqual([f("only", "copy")]);
      expect(shellArtifacts("rm -rf x y")).toEqual([f("x", "delete"), f("y", "delete")]);
      expect(shellArtifacts("mkdir -p d/e; touch n.txt")).toEqual([f("d/e", "create"), f("n.txt", "create")]);
      expect(shellArtifacts("echo hi | tee -a log1 log2")).toEqual([f("log1", "append"), f("log2", "append")]);
    });
    it("python and node one-liners", () => {
      expect(shellArtifacts(`python3 -c "import json; json.load(open('cfg.json')); open('o.txt','w').write('x')"`)).toEqual([f("o.txt", "write"), f("cfg.json", "read")]);
      expect(shellArtifacts(`python3.12 -c "from pathlib import Path; Path('a.md').read_text(); Path('b.md').write_text('')"`)).toEqual([f("a.md", "read"), f("b.md", "write")]);
      expect(shellArtifacts(`node -e "const fs=require('fs'); fs.readFileSync('p.json'); fs.writeFileSync('q.json','x'); fs.readdirSync('d')"`)).toEqual([f("p.json", "read"), f("q.json", "write"), f("d", "list")]);
      expect(shellArtifacts(`node --eval="fs.readFileSync('r')"`)).toEqual([f("r", "read")]);
      expect(shellArtifacts("python script.py")).toEqual([]);
      expect(shellArtifacts("node -e")).toEqual([]);
      expect(shellArtifacts("python - <<EOF\nopen('x','w')\nEOF")).toEqual([]);
    });
    it("git: global options, dashdash paths, no-path subcommands", () => {
      expect(shellArtifacts("git -C repo diff -- a.ts b.ts")).toEqual([{ kind: "git", value: "git diff", method: S }, f("a.ts", "read"), f("b.ts", "read")]);
      expect(shellArtifacts("git diff HEAD~1")).toEqual([{ kind: "git", value: "git diff", method: S }]);
      expect(shellArtifacts("git rm -r old.ts")).toEqual([{ kind: "git", value: "git rm", method: S }, f("old.ts", "delete")]);
      expect(shellArtifacts("git add -A . -- extra")).toEqual([{ kind: "git", value: "git add", method: S }, { kind: "file", value: ".", method: S }, { kind: "file", value: "extra", method: S }]);
      expect(shellArtifacts("git stash pop")).toEqual([{ kind: "git", value: "git stash", method: S }]);
      expect(shellArtifacts("git log --oneline")).toEqual([{ kind: "git", value: "git log", method: S }]);
      expect(shellArtifacts("git")).toEqual([]);
      expect(shellArtifacts("git frob x")).toEqual([{ kind: "git", value: "git frob", method: S }]);
    });
    it("duplicates collapse; unknown verbs yield nothing", () => {
      expect(shellArtifacts("cat a; cat a")).toEqual([f("a", "read")]);
      expect(shellArtifacts("frobnicate a b")).toEqual([]);
    });
  });

  describe("source and counted file operands (FR-TRNS-0081, 0102)", () => {
    const by = (cmd: string): Array<[string, string | undefined, string | undefined, boolean, string | undefined]> =>
      withVia(cmd).filter((a) => a.kind === "file").map((a) => [a.value, a.op, a.via, countedShellOp(a), shellSourceOf(a)]);
    it("names the verb or redirect of each file operand", () => {
      expect(by("cat a.md; head -n 5 b.md; sed -n 1p c.md; wc -l d.md")).toEqual([
        ["a.md", "read", "cat", true, "cat|head|tail"], ["b.md", "read", "head", true, "cat|head|tail"],
        ["c.md", "read", "sed", true, "sed -n"], ["d.md", "read", "wc", false, undefined],
      ]);
      expect(by("echo x > w.txt; echo y >> l.log; echo z | tee t.md; sed -i '' s/a/b/ e.md")).toEqual([
        ["w.txt", "write", ">", true, ">"], ["l.log", "append", ">>", false, ">>|tee -a"],
        ["t.md", "write", "tee", true, "tee"], ["e.md", "edit", "sed -i", true, "sed -i"],
      ]);
    });
    it("interpreter, fetch, git, glob, directory and extensionless relative operands are not counted", () => {
      expect(by(`python3 -c "open('p.json').read()"; curl -o out.bin https://h.test; git diff -- g.ts; cat *.md docs/; cat README`).map((x) => x[3])).toEqual([false, false, false, false, false, false]);
      expect(by("cat /etc/hosts ~/notes").map((x) => x[3])).toEqual([true, true]);
      expect(by("rm old.txt")).toEqual([["old.txt", "delete", "rm", true, undefined]]);
    });
    it("a counted operand wins over another source for the same path and op", () => {
      expect(by("wc -l a.md; cat a.md")).toEqual([["a.md", "read", "cat", true, "cat|head|tail"]]);
    });
  });
});

describe("shell poll loops (0116)", () => {
  it("a loop whose body runs sleep has the verb sleep; AC3 of 0052 still holds (0116.AC1)", () => {
    expect(shellVerbOf("cd /w; for i in $(seq 1 55); do [ -f a ] && break; sleep 10; done; ls")).toBe("sleep");
    expect(shellVerbOf("until test -f x; do sleep 5; done")).toBe("sleep");
    expect(shellVerbOf("while true; do\n  curl -s h && break\n  sleep 2\ndone")).toBe("sleep");
    expect(shellVerbOf("for f in *.md; do echo \"sleep 5\"; done")).toBe("for");
    expect(shellVerbOf("f=/tmp/o; sleep 100; tail $f")).toBeUndefined();
    expect(sleepsInLoop("make; sleep 1")).toBe(false);
  });
  it("a sleep call counts as a poll loop on its own; two in a row are one loop (0116.AC2)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [bash("b1", "cd /w; for i in 1 2 3; do sleep 10; done; ls")], usage(1, 0, 0, 1)).tick(30).result("b1", "x")
      .assistant("m2", [toolUse("r1", "Read", { file_path: "/w/a" })], usage(1, 0, 0, 1)).result("r1", "x")
      .assistant("m3", [bash("b2", "sleep 60; ls")], usage(1, 0, 0, 1)).tick(60).result("b2", "x")
      .assistant("m4", [bash("b3", "sleep 5")], usage(1, 0, 0, 1)).tick(5).result("b3", "x");
    const r = await runC({ main });
    const polls = r.state.diag?.repetition?.polling.items ?? [];
    expect(polls.map((p) => p.count)).toEqual([2, 1]);
    expect(r.state.stats!.counts.pollingCalls).toBe(3);
    expect(r.state.diag?.repetition?.polling.byTool).toEqual({ Bash: 3 });
  });
});
