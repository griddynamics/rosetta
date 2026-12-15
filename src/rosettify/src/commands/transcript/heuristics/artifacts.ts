/** Artifact merge, patch headers, skill and rule roles. FR-TRNS-0080 (methods), FR-TRNS-0082. Pure. */
import type { Artifact } from "../types.js";
import { filesTable } from "../tables/files.js";

const HEADER = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+?)\s*$/;

/** Artifacts from apply-patch headers (method `patch`). */
export function patchArtifacts(patch: string): Artifact[] {
  const out: Artifact[] = [];
  let last: Artifact | undefined;
  for (const line of patch.split("\n")) {
    const m = HEADER.exec(line.replace(/\r$/, ""));
    if (!m) continue;
    const path = m[2]!;
    if (m[1] === "Move to") {
      if (last) last.op = "move";
      out.push({ kind: "file", value: path, op: "create", method: "patch" });
      last = undefined;
      continue;
    }
    last = { kind: "file", value: path, op: m[1] === "Add File" ? "create" : m[1] === "Delete File" ? "delete" : "edit", method: "patch" };
    out.push(last);
  }
  return out;
}

/** Role of an instruction file by name; paths with either separator. */
export function fileRoleOf(path: string): "skill" | "rule" | undefined {
  const parts = path.replace(/\\/g, "/").split("/").filter((p) => p !== "");
  const base = parts[parts.length - 1];
  if (!base) return undefined;
  if (filesTable.skillFiles.includes(base)) return "skill";
  if (filesTable.ruleFiles.includes(base) || filesTable.ruleSuffixes.some((s) => base.endsWith(s))) return "rule";
  if (parts.slice(0, -1).some((p) => filesTable.ruleFolders.includes(p))) return "rule";
  return undefined;
}

/** Skill name of a skill file path: its parent folder. Undefined when the path has no parent. */
function skillName(path: string): string | undefined {
  const parts = path.replace(/\\/g, "/").split("/").filter((p) => p !== "");
  return parts.length >= 2 ? parts[parts.length - 2] : undefined;
}

/** Add skill and rule artifacts for READS of instruction files (same method and layer as the read). */
export function withRoles(list: Artifact[]): Artifact[] {
  const out = list.slice();
  for (const a of list) {
    if (a.kind !== "file" || a.op !== "read") continue;
    const role = fileRoleOf(a.value);
    if (!role) continue;
    const value = role === "skill" ? skillName(a.value) : a.value;
    if (!value) continue;
    const r: Artifact = { kind: role, value, op: "read", method: a.method };
    if (a.layer) r.layer = a.layer;
    out.push(r);
  }
  return mergeArtifacts(out);
}

/** Merge lists. Identical (kind, value, op, method, layer, shared) collapse; the same artifact found by several methods or layers stays listed once per each. */
export function mergeArtifacts(...lists: Artifact[][]): Artifact[] {
  const seen = new Set<string>();
  const out: Artifact[] = [];
  for (const a of lists.flat()) {
    const k = [a.kind, a.value, a.op ?? "", a.method, a.layer ?? "", a.shared ? "1" : ""].join("\0");
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out;
}
