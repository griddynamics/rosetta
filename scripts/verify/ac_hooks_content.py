#!/usr/bin/env python3
"""B2 — content gate over the hooks.json family. Read-only.

WHY THIS EXISTS
    NFR-0001's parity gate compares output file PATHS only, and ac_equivalence.py
    blanket-permits every content change to a file named hooks.json (permitted
    difference #2). Between them, a document that changed SHAPE while keeping its
    path passed every gate in PR #340: <set>-copilot/hooks/hooks.json went from the
    60-byte standalone form to a 24443-byte copy of the plugin form, and nothing
    noticed. A path-set oracle cannot see that. This gate can.

WHAT IT ASSERTS, per (set x target)
    A  PATHS     the exact hooks.json path set the target is supposed to emit
    B  IDENTITY  documents required to be byte-identical are     (codex mirror pair,
                 copilot root <-> .github/plugin)
    C  DISTINCT  documents required to DIFFER actually do        (copilot plugin form
                 vs standalone-form staging; cursor's two forms at posture=true)
    D  FORM      each document carries its own form's markers, not the other's
    E  JSON      every emitted document parses
    F  HASH      sha256 per document, printed, so any future content change is
                 visible in a diff of this gate's output rather than silently permitted

    I  SUBAGENT  FR-VAR-0070: Claude, Codex (both documents) and the Copilot plugin form
                 (both documents) register a non-empty subagent-start group (grouped
                 `SubagentStart` for Claude/Codex, flat `subagentStart` for Copilot);
                 every other hooks.json (Copilot standalone form, Cursor, Antigravity)
                 registers no subagent event key

    G  NO-HOOK   the sets that carry no hooks (NO_HOOK_SETS) hold 0 hooks.json and
                 0 *.js outside skills/harness/references/hooks/, at both postures
    H  FOLDERS   every expected folder exists; a missing folder is a FAIL, never a skip

USAGE
    python3 scripts/verify/ac_hooks_content.py [--tree DIR] [--posture true|false]
                                               [--golden DIR] [--require-golden]
      --tree     plugin output tree to check      (default: <repo>/plugins)
                 a nonexistent DIR is exit 2
      --posture  the --deterministic-hooks value  (default: false, the shipped one)
                 the value that BUILT the tree; some assertions only apply at true
      --golden   golden snapshot directory        (default: <repo>/agents/TEMP/315-golden)
      --require-golden
                 an absent snapshot is a failure (default: reported NOT RUN, exit 0)

    The golden cross-check ends in exactly one state, printed in the section header
    and in the final line:  RAN | NOT RUN -- snapshot absent at <path> | NOT APPLICABLE.
    Exit: 0 pass, 1 findings, 2 usage/environment error.

Build a posture=true tree into scratch first, never into plugins/:
    npm --prefix src/rosettify-plugins start -- --release r3 \
        --deterministic-hooks true --source $PWD \
        --output $PWD/agents/TEMP/315-merge-followup/scratch-true
    python3 scripts/verify/ac_hooks_content.py \
        --tree agents/TEMP/315-merge-followup/scratch-true --posture true
"""
import argparse, hashlib, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
GOLD = ROOT / "agents/TEMP/315-golden"

CATALOG = ROOT / "src/rosettify-plugins/plugins.json"


def load_catalog():
    """Catalog-driven (set x variant) stems: (hook_stems, no_hook_stems).

    A stem is the destination name with the target left as '{t}', for example
    'rosetta-{t}-light'. Sets that emit hooks have a non-empty `hooks` list;
    the rest must carry none. Declared-but-unpublished sets have no folders in
    the tree and are skipped per set in main() (vacuous, not failing).
    """
    cat = json.loads(CATALOG.read_text())
    hook, nohook = [], []
    for st in cat["sets"]:
        for v in st.get("variants", []):
            stem = f"{st['name']}-{{t}}{v.get('destinationSuffix', '')}"
            (hook if st.get("hooks") else nohook).append(stem)
    return hook, nohook


HARNESS_HOOKS_REF = "skills/harness/references/hooks/"

# The hooks.json path set each target must emit, and the relations between them.
# 'identical' / 'distinct' are lists of (path_a, path_b).
TARGETS = {
    "antigravity": {
        "paths": ["hooks.json"],
        "no_subagent": ["hooks.json"],
    },
    "claude": {
        "paths": ["hooks/hooks.json"],
        "subagent": {"key": "SubagentStart", "grouped": True, "paths": ["hooks/hooks.json"]},
    },
    "codex": {
        # .codex/hooks.json is a sync-time mirror of .codex-plugin/hooks.json
        "paths": [".codex-plugin/hooks.json", ".codex/hooks.json"],
        "identical": [(".codex-plugin/hooks.json", ".codex/hooks.json")],
        "subagent": {"key": "SubagentStart", "grouped": True,
                     "paths": [".codex-plugin/hooks.json", ".codex/hooks.json"]},
    },
    "copilot": {
        # FR-VAR-0030: exactly three documents, three purposes.
        #   hooks.json (root)            -- alternate-name copy of the plugin form
        #   .github/plugin/hooks.json    -- the plugin form proper
        #   hooks/hooks.json             -- the STANDALONE form, staging source for
        #                                   the copilot-standalone target
        "paths": ["hooks.json", ".github/plugin/hooks.json", "hooks/hooks.json"],
        "identical": [("hooks.json", ".github/plugin/hooks.json")],
        "distinct": [("hooks.json", "hooks/hooks.json")],
        "standalone_form": ["hooks/hooks.json"],
        "plugin_form": ["hooks.json", ".github/plugin/hooks.json"],
        "subagent": {"key": "subagentStart", "grouped": False,
                     "paths": ["hooks.json", ".github/plugin/hooks.json"]},
        "no_subagent": ["hooks/hooks.json"],
    },
    "copilot-standalone": {
        "paths": [".github/hooks/hooks.json"],
        "standalone_form": [".github/hooks/hooks.json"],
        "no_subagent": [".github/hooks/hooks.json"],
    },
    "cursor": {
        #   hooks.json (root)   -- the STANDALONE form, staging for cursor-standalone
        #   hooks/hooks.json    -- the plugin form (what plugin.json points at)
        "paths": ["hooks.json", "hooks/hooks.json"],
        # At posture=false both legitimately reduce to {"version":1,"hooks":{}},
        # so the distinctness of the two forms is only observable at posture=true.
        "distinct_at_true": [("hooks.json", "hooks/hooks.json")],
        "no_subagent": ["hooks.json", "hooks/hooks.json"],
    },
    "cursor-standalone": {
        "paths": [".cursor/hooks.json"],
        "no_subagent": [".cursor/hooks.json"],
    },
}

# Markers that tell the two Copilot forms apart. The standalone form addresses hooks
# at .github/hooks/ and carries a present-but-empty sessionStart; the plugin form
# probes the marketplace install root instead.
PLUGIN_FORM_MARKER = "agent-plugins"       # the $HOME/.vscode/agent-plugins probe loop
STANDALONE_FORM_MARKER = ".github/hooks/"  # in-repo extraction path


def digest(p: pathlib.Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


class Check:
    def __init__(self):
        self.failures = []
        self.checked = 0

    def fail(self, plugin, msg):
        self.failures.append(f"  FAIL  {plugin}: {msg}")

    def ok(self):
        self.checked += 1


def plugin_name(stem: str, target: str) -> str:
    return stem.replace("{t}", target)


def check_no_hooks(tree: pathlib.Path, plugin: str, c: Check):
    base = tree / plugin
    if not base.is_dir():
        c.fail(plugin, f"missing folder {plugin} under {tree}")
        return
    stray = sorted(
        p.relative_to(base).as_posix()
        for p in list(base.rglob("hooks.json")) + list(base.rglob("*.js"))
        if HARNESS_HOOKS_REF not in p.as_posix()
    )
    if stray:
        for rel in stray:
            c.fail(plugin, f"{rel}: a no-hook set must carry no hooks.json or *.js")
    else:
        c.ok()


def check_plugin(tree: pathlib.Path, plugin: str, spec: dict, posture_true: bool, c: Check):
    base = tree / plugin
    if not base.is_dir():
        c.fail(plugin, f"missing folder {plugin} under {tree}")
        return

    # --- A. PATHS -----------------------------------------------------------
    expected = set(spec["paths"])
    actual = {
        str(p.relative_to(base).as_posix())
        for p in base.rglob("hooks.json")
        if "harness/references/hooks/" not in str(p.as_posix())
    }
    if actual != expected:
        for extra in sorted(actual - expected):
            c.fail(plugin, f"unexpected hooks.json at {extra}")
        for missing in sorted(expected - actual):
            c.fail(plugin, f"missing hooks.json at {missing}")
        return
    c.ok()

    present = {rel: base / rel for rel in expected}

    # --- E. JSON validity ---------------------------------------------------
    parsed = {}
    for rel, path in present.items():
        try:
            parsed[rel] = json.loads(path.read_text())
            c.ok()
        except json.JSONDecodeError as e:
            c.fail(plugin, f"{rel} is not valid JSON: {e}")

    # --- B. IDENTITY --------------------------------------------------------
    for a, b in spec.get("identical", []):
        if digest(present[a]) != digest(present[b]):
            c.fail(plugin, f"{a} and {b} must be byte-identical, they differ")
        else:
            c.ok()

    # --- C. DISTINCTNESS ----------------------------------------------------
    pairs = list(spec.get("distinct", []))
    if posture_true:
        pairs += list(spec.get("distinct_at_true", []))
    for a, b in pairs:
        if digest(present[a]) == digest(present[b]):
            c.fail(
                plugin,
                f"{a} and {b} must be DIFFERENT documents, they are byte-identical "
                f"({present[a].stat().st_size} B) — the two forms have collapsed",
            )
        else:
            c.ok()

    # --- I. SUBAGENT ----------------------------------------------------------
    check_subagent(plugin, spec, parsed, c)

    # --- D. FORM MARKERS ----------------------------------------------------
    for rel in spec.get("standalone_form", []):
        text = present[rel].read_text()
        doc = parsed.get(rel, {})
        if PLUGIN_FORM_MARKER in text:
            c.fail(plugin, f"{rel} is the standalone form but carries the plugin-form "
                           f"marketplace probe ({PLUGIN_FORM_MARKER!r})")
        else:
            c.ok()
        hooks = doc.get("hooks", {}) if isinstance(doc, dict) else {}
        if "sessionStart" not in hooks:
            c.fail(plugin, f"{rel} standalone form must carry a present sessionStart key")
        elif hooks["sessionStart"] != []:
            c.fail(plugin, f"{rel} standalone form must carry an EMPTY sessionStart, "
                           f"found {len(hooks['sessionStart'])} entr(y/ies)")
        else:
            c.ok()

    for rel in spec.get("plugin_form", []):
        if STANDALONE_FORM_MARKER in present[rel].read_text():
            c.fail(plugin, f"{rel} is the plugin form but addresses hooks at "
                           f"{STANDALONE_FORM_MARKER!r}, the standalone path")
        else:
            c.ok()


def check_subagent(plugin: str, spec: dict, parsed: dict, c: Check):
    """I. SUBAGENT (FR-VAR-0070): registered where the payload is injected, absent elsewhere."""
    def events(rel):
        doc = parsed.get(rel, {})
        hooks = doc.get("hooks", {}) if isinstance(doc, dict) else {}
        # Antigravity wraps everything under one arbitrary key; unwrap it for the key scan.
        if len(doc) == 1 and isinstance(next(iter(doc.values())), dict):
            hooks = next(iter(doc.values()))
        return hooks if isinstance(hooks, dict) else {}

    for rel in spec.get("no_subagent", []):
        found = [k for k in events(rel) if k.lower() == "subagentstart"]
        if found:
            c.fail(plugin, f"{rel} must register no subagent event, found {found}")
        else:
            c.ok()

    sub = spec.get("subagent")
    if not sub:
        return
    for rel in sub["paths"]:
        hooks = events(rel)
        groups = hooks.get(sub["key"])
        others = [k for k in hooks if k.lower() == "subagentstart" and k != sub["key"]]
        if others:
            c.fail(plugin, f"{rel}: subagent event key must be exactly {sub['key']!r}, found {others}")
            continue
        if not isinstance(groups, list) or not groups:
            c.fail(plugin, f"{rel}: missing or empty {sub['key']!r} group")
            continue
        entries = [e for g in groups for e in g.get("hooks", [])] if sub["grouped"] else groups
        if sub["grouped"] and not all(isinstance(g, dict) and "hooks" in g for g in groups):
            c.fail(plugin, f"{rel}: {sub['key']!r} entries must be grouped {{matcher, hooks}}")
        elif not entries:
            c.fail(plugin, f"{rel}: {sub['key']!r} group holds no hook entries")
        else:
            c.ok()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tree", default=str(ROOT / "plugins"))
    ap.add_argument("--posture", default="false", choices=["true", "false"])
    ap.add_argument("--golden", default=str(GOLD))
    ap.add_argument("--require-golden", action="store_true")
    args = ap.parse_args()

    tree = pathlib.Path(args.tree)
    gold_dir = pathlib.Path(args.golden)
    if not tree.is_dir():
        print(f"ac_hooks_content.py: --tree {tree} is not a directory", file=sys.stderr)
        return 2
    posture_true = args.posture == "true"
    print(f"=== B2 hooks.json content gate — tree={tree} "
          f"--deterministic-hooks {args.posture} ===")

    all_hook, all_nohook = load_catalog()
    present = lambda stem: any((tree / plugin_name(stem, t)).is_dir() for t in TARGETS)
    HOOK_SETS = [x for x in all_hook if present(x)]
    NO_HOOK_SETS = [x for x in all_nohook if present(x)]
    for x in all_hook + all_nohook:
        if x not in HOOK_SETS + NO_HOOK_SETS:
            print(f"  SKIP  {x}: no folder in tree (declared, not built)")

    c = Check()
    for target, spec in TARGETS.items():
        for s in HOOK_SETS:
            check_plugin(tree, plugin_name(s, target), spec, posture_true, c)
        for s in NO_HOOK_SETS:
            check_no_hooks(tree, plugin_name(s, target), c)

    # --- F. HASHES ----------------------------------------------------------
    print("\n--- content hashes per (set x target) ---")
    for target in TARGETS:
        for s in HOOK_SETS:
            plugin = plugin_name(s, target)
            base = tree / plugin
            if not base.is_dir():
                continue
            for rel in TARGETS[target]["paths"]:
                p = base / rel
                if p.is_file():
                    print(f"  {digest(p)[:16]}  {p.stat().st_size:>7} B  {plugin}/{rel}")

    # --- golden cross-check: the standalone-form staging document ------------
    gold = gold_dir / "core-copilot/hooks/hooks.json"
    if posture_true:
        state = "NOT APPLICABLE — posture=true"
        print(f"\n--- golden cross-check: {state} ---")
    elif not gold.is_file():
        state = f"NOT RUN — snapshot absent at {gold}"
        print(f"\n--- golden cross-check: {state} ---")
        if args.require_golden:
            c.fail("golden", f"--require-golden given but snapshot absent at {gold}")
    else:
        state = "RAN"
        print(f"\n--- golden cross-check: {state} ---")
        for s in HOOK_SETS:
            plugin = plugin_name(s, "copilot")
            cur = tree / plugin / "hooks/hooks.json"
            if not cur.is_file():
                c.fail(plugin, f"hooks/hooks.json missing, cannot compare with golden {gold}")
                continue
            if digest(cur) == digest(gold):
                print(f"  PASS  {plugin}/hooks/hooks.json matches golden standalone form")
                c.ok()
            else:
                c.fail(plugin, f"hooks/hooks.json ({cur.stat().st_size} B) does not match "
                               f"the golden standalone form ({gold.stat().st_size} B) at {gold}")

    print()
    if c.checked == 0:
        c.fail("gate", "0 assertions ran: a vacuous pass is a failure")
    if c.failures:
        print(f"{len(c.failures)} failure(s), {c.checked} assertion(s) passed:")
        for f in c.failures:
            print(f)
        print(f"\nHOOKS CONTENT: FAILURES PRESENT (golden cross-check: {state})")
        return 1
    print(f"all {c.checked} assertion(s) passed")
    print(f"HOOKS CONTENT: ALL PASS (golden cross-check: {state})")
    return 0


sys.exit(main())
