/** Shell heuristic tables (FR-TRNS-0081). Data only: a new verb or option is a row edit, no code change. */

export type ShellOp = "read" | "write" | "append" | "edit" | "delete" | "list" | "search" | "copy" | "move" | "create";

export interface PatternRow {
  /** Capture group 1 is the path. */
  re: RegExp;
  op: ShellOp;
}

export interface InterpreterRow {
  /** Flags whose next argument (or `=value`) is the code. */
  flags: string[];
  patterns: PatternRow[];
}

export interface GitRow {
  /** Operation recorded on the path arguments; absent means paths carry no operation. */
  op?: ShellOp;
  /** `all` = every non-option argument is a path; `dashdash` = only arguments after `--`; `none`. */
  paths: "all" | "dashdash" | "none";
}

export const shellTable = {
  /** Verb lists per operation. `edit` is reached by `sed -i`, not by a verb. */
  verbs: {
    read: ["cat", "head", "tail", "nl", "less", "more", "bat", "tac", "wc"],
    script: ["sed", "awk", "gawk"],
    search: ["rg", "grep", "egrep", "fgrep", "ag", "ack", "find"],
    list: ["ls", "tree"],
    write: ["tee"],
    copy: ["cp"],
    move: ["mv"],
    delete: ["rm", "rmdir", "unlink"],
    create: ["mkdir", "touch"],
  } as Record<string, string[]>,
  /** Options that take a following value, per verb (so the value is not taken for a path). */
  optionsWithValue: {
    head: ["-n", "-c", "--lines", "--bytes"],
    tail: ["-n", "-c", "--lines", "--bytes"],
    sed: ["-e", "-f", "--expression", "--file", "-l", "--line-length"],
    awk: ["-f", "-v", "-F", "--file", "--assign", "--field-separator"],
    gawk: ["-f", "-v", "-F", "--file", "--assign", "--field-separator"],
    grep: ["-e", "-f", "-A", "-B", "-C", "-m", "--include", "--exclude", "--exclude-dir", "--regexp", "--file", "--max-count", "--color"],
    egrep: ["-e", "-f", "-A", "-B", "-C", "-m", "--include", "--exclude", "--exclude-dir", "--regexp", "--file", "--max-count"],
    fgrep: ["-e", "-f", "-A", "-B", "-C", "-m", "--include", "--exclude", "--exclude-dir", "--regexp", "--file", "--max-count"],
    rg: ["-e", "-f", "-g", "-t", "-T", "-A", "-B", "-C", "-m", "-j", "--glob", "--type", "--type-not", "--regexp", "--file", "--max-count", "--max-depth", "--threads"],
    ag: ["-G", "-A", "-B", "-C", "-m", "--ignore", "--depth"],
    ack: ["-A", "-B", "-C", "-m", "--type"],
    ls: ["-I", "--ignore", "--sort", "--time", "--color"],
    tree: ["-L", "-I", "-P", "--charset"],
    tee: [],
    cp: ["-t", "--target-directory", "-S", "--suffix"],
    mv: ["-t", "--target-directory", "-S", "--suffix"],
    rm: [],
    mkdir: ["-m", "--mode"],
    touch: ["-d", "-t", "-r", "--date", "--reference"],
    curl: ["-o", "--output"],
    wget: ["-O", "--output-document"],
  } as Record<string, string[]>,
  /** Options naming a regexp or pattern file: patterns come from these, every positional is a path. */
  patternOptions: ["-e", "--regexp", "-f", "--file"],
  /** Pattern option values that are searched patterns (a `-f` value is a file, not a query). */
  queryOptions: ["-e", "--regexp"],
  /** Leading words that wrap or introduce a command. */
  wrappers: ["sudo", "env", "command", "time", "nohup", "nice", "exec", "builtin", "stdbuf", "timeout"],
  keywords: ["if", "then", "else", "elif", "do", "while", "until", "!", "{", "}", "fi", "done"],
  /** Shells whose `-c <string>` argument is parsed again. */
  shells: ["bash", "sh", "zsh", "dash", "ksh"],
  shellFlags: ["-c", "-lc", "-ic", "-ec", "-cl"],
  /** Verbs that fetch URLs (any `http(s)://` token is recorded for any verb; this list names the fetchers). */
  urlVerbs: ["curl", "wget", "http", "https", "xh"],
  /** Interpreters with one-liner flags; version suffixes (`python3.12`) are stripped before lookup. */
  interpreters: {
    python: {
      flags: ["-c"],
      patterns: [
        { re: /open\(\s*[rRbBuU]*['"]([^'"]+)['"]\s*,\s*['"][^'"]*[wax+][^'"]*['"]/g, op: "write" },
        { re: /open\(\s*['"]([^'"]+)['"]\s*(?:\)|,\s*['"][rbt]*['"]\s*[,)]|,\s*[A-Za-z_]+\s*=)/g, op: "read" },
        { re: /Path\(\s*['"]([^'"]+)['"]\s*\)\s*\.\s*(?:read_text|read_bytes)\b/g, op: "read" },
        { re: /Path\(\s*['"]([^'"]+)['"]\s*\)\s*\.\s*(?:write_text|write_bytes)\b/g, op: "write" },
      ],
    },
    node: {
      flags: ["-e", "-p", "--eval", "--print"],
      patterns: [
        { re: /(?:readFileSync|readFile)\(\s*['"`]([^'"`]+)['"`]/g, op: "read" },
        { re: /(?:writeFileSync|writeFile|appendFileSync|appendFile)\(\s*['"`]([^'"`]+)['"`]/g, op: "write" },
        { re: /(?:readdirSync|readdir)\(\s*['"`]([^'"`]+)['"`]/g, op: "list" },
      ],
    },
  } as Record<string, InterpreterRow>,
  /** Interpreter name aliases onto an `interpreters` key. */
  interpreterAliases: { python3: "python", nodejs: "node" } as Record<string, string>,
  /** Git subcommands; `git <subcommand>` is always recorded, paths per row. */
  git: {
    add: { paths: "all" },
    rm: { op: "delete", paths: "all" },
    mv: { op: "move", paths: "all" },
    restore: { op: "write", paths: "all" },
    checkout: { op: "write", paths: "dashdash" },
    reset: { paths: "dashdash" },
    diff: { op: "read", paths: "dashdash" },
    log: { op: "read", paths: "dashdash" },
    show: { op: "read", paths: "dashdash" },
    blame: { op: "read", paths: "all" },
    status: { paths: "dashdash" },
    commit: { paths: "dashdash" },
    stash: { paths: "none" },
  } as Record<string, GitRow>,
  /** Git global options that take a value. */
  gitGlobalValueOptions: ["-C", "-c", "--git-dir", "--work-tree", "--namespace"],
  /** Redirect targets that are not files. */
  ignoredTargets: ["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty", "-"],
};
