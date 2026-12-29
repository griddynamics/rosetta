"""Variants of the instructions: a private copy to edit, a frozen build to run."""
import os
import re
import shutil
import subprocess

from .base import TrialError, copy_tree, now, read_json, tree_hash, words, write_json


def git(tree, *args, data=None, check=True):
    r = subprocess.run(["git", "-C", tree, *args], input=data, capture_output=True, text=True, errors="surrogateescape")
    if check and r.returncode:
        raise TrialError(f"git {args[0]}: {r.stderr.strip()[-300:]}")
    return r.stdout


def base_commit(exp):
    """The commit all variants start from; fixed at first use."""
    build = exp.cfg["build"]
    if not build.get("repo"):
        raise TrialError("set build.repo in trial.json (the repository that holds the instructions)")
    path = exp.at("state", "base.json")
    known = read_json(path)
    if known is None:
        commit = git(exp.path(build["repo"]), "rev-parse", "--verify", build.get("base_ref", "HEAD") + "^{commit}").strip()
        known = {"repo": exp.path(build["repo"]), "ref": build.get("base_ref"), "commit": commit}
        write_json(path, known)
    return known["commit"]


def checkout(exp, target):
    """A private working copy at the base commit, without a way to push."""
    commit = base_commit(exp)
    if not os.path.isdir(target):
        git(exp.root, "clone", "-q", "--shared", "--no-checkout", exp.path(exp.cfg["build"]["repo"]), target)
        git(target, "remote", "remove", "origin")
        git(target, "checkout", "-q", "--detach", commit)
    return target


def valid(name):
    if not re.fullmatch(r"[A-Za-z0-9][\w.-]*", name):
        raise TrialError(f"variant name '{name}': letters, digits, dot, dash and underscore only")


def patch_text(exp, name):
    tree = exp.at("variants", name)
    if not os.path.isdir(tree):
        raise TrialError(f"variant '{name}' has no working copy (variants/{name})")
    git(tree, "add", "-A", "-N", ".")
    return git(tree, "diff", "--binary", base_commit(exp))


def new(exp, name, source=None, patch=None):
    valid(name)
    tree = exp.at("variants", name)
    if os.path.exists(tree) or name in exp.cfg["variants"]:
        raise TrialError(f"variant '{name}' exists")
    delta = patch_text(exp, source) if source else ""
    checkout(exp, tree)
    for text in filter(None, (delta, open(exp.path(patch), encoding="utf-8", errors="surrogateescape").read() if patch else "")):
        git(tree, "apply", "--whitespace=nowarn", "-", data=text)
    entry = dict(exp.cfg["variants"].get(source, {}) if source else {})
    entry["build"] = name
    exp.cfg["variants"][name] = entry
    exp.save_config()
    print(f"edit {tree}, then: variant build {name}")


def generate(exp, tree, out):
    cfg = exp.cfg["build"]
    command = cfg["command"]
    joined = command if isinstance(command, str) else " ".join(command)
    if "@latest" in joined or "PIN_A_VERSION" in joined:
        raise TrialError("build.command must name an exact generator version, so that all variants are built alike")
    argv = [w.replace("{tree}", tree).replace("{out}", out).replace("{repo}", exp.path(cfg["repo"])) for w in words(command)]
    os.makedirs(out)
    r = subprocess.run(argv, cwd=tree, stdin=subprocess.DEVNULL, capture_output=True, text=True, errors="replace")
    if r.returncode:
        raise TrialError(f"generator failed ({r.returncode}): {(r.stderr or r.stdout).strip()[-400:]}")
    return argv


def differ(a, b):
    return sorted(p for p in set(a) | set(b) if a.get(p) != b.get(p))


def build(exp, name):
    """Build the unchanged base first; it must equal what the repository ships. Then build and freeze the variant."""
    valid(name)
    tree, out = exp.at("variants", name), exp.at("builds", name)
    if not os.path.isdir(tree):
        raise TrialError(f"no working copy variants/{name}; create it with: variant new {name}")
    if os.path.exists(out):
        raise TrialError(f"build '{name}' exists and is frozen; make a new variant: variant new <name> --from {name}")
    cfg = exp.cfg["build"]
    work = exp.at("state", f"build-{os.getpid()}")
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    try:
        clean = checkout(exp, os.path.join(work, "tree"))
        argv = generate(exp, clean, os.path.join(work, "base"))
        base = {}
        for agent, product in cfg["products"].items():
            made = os.path.join(work, "base", product)
            if not os.path.isdir(made):
                raise TrialError(f"the generator made no '{product}'")
            base[agent] = tree_hash(made)[1]
            if cfg.get("shipped"):
                shipped = os.path.join(clean, cfg["shipped"], product)
                if not os.path.isdir(shipped):
                    raise TrialError(f"the repository ships no {cfg['shipped']}/{product} to compare with")
                bad = differ(base[agent], tree_hash(shipped)[1])
                if bad:
                    raise TrialError(f"the generator is not the one that made the shipped {product}: {len(bad)} files differ in a build "
                                     f"of the unchanged base, such as {', '.join(bad[:3])}. Nothing was built. Use the generator version "
                                     "that made them, or a base_ref where they are in step")
        generate(exp, tree, os.path.join(work, "new"))
        manifest = {"variant": name, "built": now(), "base_commit": base_commit(exp), "command": argv,
                    "base_checked_against": cfg.get("shipped") or "NOT CHECKED", "products": {}}
        os.makedirs(os.path.join(work, "frozen"))
        report = []
        for agent, product in cfg["products"].items():
            made = os.path.join(work, "new", product)
            if not os.path.isdir(made):
                raise TrialError(f"the generator made no '{product}' for the variant")
            digest, files = tree_hash(made)
            changed = differ(base[agent], files)
            manifest["products"][agent] = {"sha": digest, "changed": changed}
            shutil.move(made, os.path.join(work, "frozen", agent))
            report.append(f"{agent} {len(changed)} files differ from the base" if changed else f"{agent} IDENTICAL to the base")
        write_json(os.path.join(work, "frozen", "manifest.json"), manifest)
        os.rename(os.path.join(work, "frozen"), out)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"built {name}: {'; '.join(report)}; base check: {manifest['base_checked_against']}")


def add(exp, name, tool, folder):
    """Freeze a ready plugin folder (a released one, or of another product)."""
    valid(name)
    src, out = exp.path(folder), exp.at("builds", name)
    if not os.path.isdir(src):
        raise TrialError(f"no folder {src}")
    if os.path.exists(os.path.join(out, tool)):
        raise TrialError(f"build '{name}' for {tool} exists and is frozen")
    os.makedirs(out, exist_ok=True)
    copy_tree(src, os.path.join(out, tool))
    path = os.path.join(out, "manifest.json")
    manifest = read_json(path) or {"variant": name, "built": now(), "base_checked_against": "ready folder", "products": {}}
    manifest["products"][tool] = {"sha": tree_hash(os.path.join(out, tool))[0], "changed": None}
    write_json(path, manifest)
    exp.cfg["variants"].setdefault(name, {"prefix": ""})["build"] = name
    exp.save_config()
    print(f"frozen {name} for {tool}")


def frozen(exp, variant, tool):
    """(folder, hash) of the build a run uses; refuses a build that changed after it was frozen."""
    build_name = variant.get("build")
    if not build_name:
        return None, None
    manifest = read_json(exp.at("builds", build_name, "manifest.json"))
    if manifest is None:
        raise TrialError(f"variant is not built: variant build {build_name}")
    if tool not in manifest["products"]:
        raise TrialError(f"build '{build_name}' has nothing for {tool}")
    folder = exp.at("builds", build_name, tool)
    digest = tree_hash(folder)[0]
    if digest != manifest["products"][tool]["sha"]:
        raise TrialError(f"build '{build_name}' for {tool} was changed after it was frozen; make a new variant")
    return folder, digest
