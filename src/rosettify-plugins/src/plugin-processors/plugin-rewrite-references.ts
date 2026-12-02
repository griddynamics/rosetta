// FR-ARCH-0049, FR-COPY-0032 — content-only reference rewrite via frame lookup
// Complete boundary-delimited path token replacement only (FR-ARCH-0037)
// FR-ARCH-0004: no hardcoded target/release/folder names; lookup built entirely from frames + specEntries.

import { escapeRegExp } from '../escaping/regexp.js';
import { updatePluginFrame } from '../frames.js';
import type { FileProcessingFrame, PluginProcessingFrame } from '../types.js';

/**
 * pluginRewriteReferences: build lookup from frames (sourcePath to targetPath, plugin-root-relative)
 * + unambiguous folder pairs from SpecEntry source to target folder mappings.
 * Replace only complete boundary-delimited path tokens (FR-ARCH-0037).
 * Content-only; bootstrap payload gets it too via FR-HOOK-0008.
 * FR-ARCH-0049
 */
export function pluginRewriteReferences(
  p: PluginProcessingFrame,
): PluginProcessingFrame {
  const { frames, spec } = p;

  // Build the full rewrite lookup (FR-ARCH-0049):
  //   1. File-level pairs from frames: (sourcePath to plugin-root-relative targetPath)
  //   2. Unambiguous folder-level pairs: source folder has exactly one plugin-root-relative target
  const renamePairs = buildRenamePairs(frames, spec);

  if (renamePairs.length === 0) return p;

  // Rewrite content in all text frames; matcher and per-pair regexes are built once per call
  const plan = createRewritePlan(renamePairs);
  let changed = false;
  const rewrittenFrames = frames.map((frame) => {
    if (frame.isBinary || frame.target_contents === null || frame.verbatim) return frame;

    const content = frame.target_contents as string;
    const newContent = applyRenamePairs(content, renamePairs, plan);

    if (newContent === content) return frame;
    changed = true;
    return { ...frame, target_contents: newContent } as FileProcessingFrame;
  });

  if (!changed) return p;

  return updatePluginFrame(p, (draft) => {
    draft.frames = rewrittenFrames as typeof draft.frames;
  });
}

/**
 * Apply a set of rename pairs to content string references.
 * Applied longest/most-specific first (FR-ARCH-0049).
 * Only complete boundary-delimited occurrences (FR-ARCH-0037).
 */
export function applyFolderRewrites(
  content: string,
  pairs: Array<[string, string]>,
): string {
  return applyRenamePairs(content, pairs);
}

/**
 * Build the ordered rename pairs for a plugin target.
 * FR-ARCH-0049: pairs come from:
 *   1. File-level pairs: frames whose sourcePath differs from plugin-root-relative target.
 *      Only frames whose target is under the baseSubfolder namespace are included.
 *      Frames placed outside the baseSubfolder (e.g. codex .codex/agents/) are disk-placement
 *      targets, not content-referenced files, and must not generate rewrite pairs.
 *   2. Unambiguous, pure-relocation folder-level pairs from SpecEntry source to target folder
 *      mappings. A source folder is "unambiguous" when ALL its specEntries under the baseSubfolder
 *      namespace map to the SAME plugin-root-relative target folder. If a source folder maps to two
 *      different targets (e.g. rules -> instructions AND rules -> rules), no folder pair is emitted.
 *      Entries outside the baseSubfolder namespace are excluded from both mapping and pairs.
 *      A folder pair is emitted ONLY when the mapping is a pure relocation: for every in-scope frame
 *      whose sourcePath sits directly inside the source folder, its plugin-root-relative target must
 *      land as exactly one path segment under the target folder (an extension-only rename such as
 *      `.md`->`.mdc` still qualifies). If any such frame lands deeper (e.g. `workflows/x.md` ->
 *      `skills/x/SKILL.md`), the mapping restructures document paths and no folder pair is emitted —
 *      a bare folder token would carry no document identity there and would corrupt prose/glob text
 *      that merely contains the token. Only the exact per-document pairs from step 1 apply.
 *      Correcting a prose/glob string that names such a mapping is not this processor's job —
 *      that is `pluginReplaceLiterals` (FR-ARCH-0058), composed per spec.
 *
 * All paths are stripped of the spec's baseSubfolder prefix to give plugin-root-relative paths,
 * matching how document bodies reference sibling files (relative to plugin root, not output root).
 *
 * FR-ARCH-0004: no literal target/release/folder names; all values come from frame/spec data.
 */
export function buildRenamePairs(
  frames: PluginProcessingFrame['frames'],
  spec: PluginProcessingFrame['spec'],
): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  const seen = new Set<string>();
  const base = spec.baseSubfolder; // e.g. '' | '.cursor' | '.github' | '.agents'
  const basePrefix = base ? base + '/' : '';

  // Helper: strip baseSubfolder prefix from a target path to get plugin-root-relative path
  function stripBase(targetPath: string): string {
    if (!base) return targetPath;
    return targetPath.startsWith(basePrefix) ? targetPath.slice(basePrefix.length) : targetPath;
  }

  // Helper: is this target path within the baseSubfolder namespace?
  // When base is empty (''), all targets are in-scope.
  // When base is set (e.g. '.agents'), only targets starting with '.agents/' are in-scope.
  function isInScope(targetPath: string): boolean {
    if (!base) return true;
    return targetPath.startsWith(basePrefix);
  }

  // Helper: parent folder of a plugin-root-relative path (no trailing slash).
  function parentOf(path: string): string {
    const i = path.lastIndexOf('/');
    return i >= 0 ? path.slice(0, i) : '';
  }

  // Discriminant (FR-ARCH-0049): a source-folder -> target-folder mapping is a pure folder
  // relocation only if every in-scope frame whose sourcePath sits directly inside srcFolder
  // lands as exactly one path segment under pluginRelTarget. Derived purely from frame data —
  // no hardcoded folder/target literals (FR-ARCH-0004).
  function isPureFolderRelocation(srcFolder: string, pluginRelTarget: string): boolean {
    const tgtPrefix = pluginRelTarget + '/';
    for (const frame of frames) {
      if (!isInScope(frame.target)) continue;
      if (parentOf(frame.sourcePath) !== srcFolder) continue;
      const frameTarget = stripBase(frame.target);
      if (!frameTarget.startsWith(tgtPrefix)) return false;
      if (frameTarget.slice(tgtPrefix.length).includes('/')) return false;
    }
    return true;
  }

  // 1. File-level pairs from frames (FR-ARCH-0049)
  // For every frame whose path changed (sourcePath to plugin-root-relative target).
  // Exclude frames whose target is outside baseSubfolder (disk-placement only, not content refs).
  // Ghost frames (source.length === 0, null content): only emit pair if target stays in the same
  // folder as source. Cross-folder ghost pairs arise when a file is excluded from entry A (folder X)
  // but processed by entry B (folder Y); the real frame from entry B takes precedence for references.
  for (const frame of frames) {
    if (!isInScope(frame.target)) continue;
    const pluginRelTarget = stripBase(frame.target);
    if (pluginRelTarget !== frame.sourcePath) {
      if (frame.source.length === 0 && frame.target_contents === null) {
        // Ghost frame (excluded file, never materialized): only same-folder renames (e.g. .md → .mdc)
        // generate valid pairs. Cross-folder ghost pairs arise when a file is excluded from entry A
        // (folder X) but processed by entry B (folder Y); the real frame from B takes precedence.
        const parentOf = (p: string): string => { const i = p.lastIndexOf('/'); return i >= 0 ? p.slice(0, i + 1) : ''; };
        if (parentOf(pluginRelTarget) !== parentOf(frame.sourcePath)) continue;
      }
      const key = frame.sourcePath + ' ' + pluginRelTarget;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push([frame.sourcePath, pluginRelTarget]);
      }
    }
  }

  // 2. Unambiguous folder-level pairs from SpecEntry source to target (FR-ARCH-0049)
  // Only emit a folder pair when:
  //   - All in-scope specEntries for a source folder agree on a single plugin-root-relative target
  //   - The target folder name differs from the source folder name
  // If a source folder appears in multiple entries with different targets (e.g. rules -> both
  //   instructions AND rules), no folder pair is emitted for that source (ambiguous).
  // Entries whose target is outside the baseSubfolder namespace are excluded.
  const srcToTargets = new Map<string, Set<string>>();
  for (const entry of spec.specEntries) {
    const srcFolder = entry.source.replace(/\/?\*.*$/, '');
    const tgtFolder = entry.target;
    if (!srcFolder || !tgtFolder) continue;
    if (!isInScope(tgtFolder)) continue; // out-of-namespace: disk-placement target, skip
    const pluginRelTarget = stripBase(tgtFolder);
    if (!srcToTargets.has(srcFolder)) {
      srcToTargets.set(srcFolder, new Set());
    }
    srcToTargets.get(srcFolder)!.add(pluginRelTarget);
  }

  for (const [srcFolder, targets] of srcToTargets) {
    if (targets.size !== 1) continue; // ambiguous: multiple distinct targets for this source folder
    const [pluginRelTarget] = targets;
    if (srcFolder === pluginRelTarget) continue; // same name: no rewrite needed
    if (!isPureFolderRelocation(srcFolder, pluginRelTarget)) continue; // restructuring: exact pairs only

    const key = 'folder:' + srcFolder + '/ ' + pluginRelTarget + '/';
    if (!seen.has(key)) {
      seen.add(key);
      pairs.push([srcFolder + '/', pluginRelTarget + '/']);
    }
  }


  // Sort: longest from-string first (most-specific pair applied first to avoid partial overlaps)
  pairs.sort((a, b) => b[0].length - a[0].length);

  return pairs;
}

/**
 * Per-pair-array rewrite plan: lazily built so a call with nothing to rewrite pays nothing.
 * `unsupported` (an empty `from`) routes the call to the reference algorithm.
 */
interface RewritePlan {
  unsupported: boolean;
  regexes: Array<RegExp | undefined>;
  scanner?: RegExp;
  closure?: Map<string, number[]>;
}

function createRewritePlan(pairs: Array<[string, string]>): RewritePlan {
  return {
    unsupported: pairs.some(([from]) => from === ''),
    regexes: new Array(pairs.length),
  };
}

function escapeRegex(from: string): string {
  return from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Same regex as rewritePathToken (FR-ARCH-0037), compiled once per pair per plan.
function pathTokenRegex(from: string): RegExp {
  return new RegExp('(?<!\\.[A-Za-z][A-Za-z0-9_-]*/)(?<![A-Za-z0-9_-])' + escapeRegex(from), 'g');
}

function ensureScanner(plan: RewritePlan, pairs: Array<[string, string]>): void {
  if (plan.scanner) return;
  const unique = [...new Set(pairs.map(([from]) => from))];
  // Longest first: at each start position the alternation yields the longest `from` there.
  unique.sort((a, b) => b.length - a.length);
  // Zero-width lookahead visits every start position, so nested/overlapping froms are all seen.
  plan.scanner = new RegExp('(?=(' + unique.map(escapeRegex).join('|') + '))', 'g');
  // Containment closure: a found `from` also implies every pair whose `from` is a substring of it.
  const closure = new Map<string, number[]>();
  for (const found of unique) {
    const idx: number[] = [];
    pairs.forEach(([from], i) => { if (found.includes(from)) idx.push(i); });
    closure.set(found, idx);
  }
  plan.closure = closure;
}

// Superset of the pair indices whose `from` occurs in `text` (boundary rules ignored on purpose).
function findCandidates(text: string, pairs: Array<[string, string]>, plan: RewritePlan): Set<number> {
  ensureScanner(plan, pairs);
  const scanner = plan.scanner!;
  const closure = plan.closure!;
  const candidates = new Set<number>();
  scanner.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = scanner.exec(text)) !== null) {
    for (const i of closure.get(m[1])!) candidates.add(i);
    scanner.lastIndex = m.index + 1;
  }
  return candidates;
}

/**
 * Apply rename pairs to a content string.
 * Applies longest/most-specific first (pairs must already be sorted).
 * Only complete boundary-delimited path tokens are replaced (FR-ARCH-0037).
 *
 * Equivalent to applying each pair in order when its `from` is present (FR-ARCH-0049); one scan
 * finds the candidate pairs instead of one `includes` per pair. Any text change invalidates the
 * candidate set (a `to` or an edit boundary can create a later `from`), so it is recomputed from
 * the current text. A present-but-blocked `from` leaves the text unchanged and keeps the set.
 */
function applyRenamePairs(
  content: string,
  pairs: Array<[string, string]>,
  plan: RewritePlan = createRewritePlan(pairs),
): string {
  if (plan.unsupported) return applyRenamePairsReference(content, pairs);
  let result = content;
  let candidates: Set<number> | null = null;
  for (let i = 0; i < pairs.length; i++) {
    const [from, to] = pairs[i];
    if (from === to) continue; // no-op pair
    if (candidates === null) candidates = findCandidates(result, pairs, plan);
    if (!candidates.has(i)) continue;
    const regex = (plan.regexes[i] ??= pathTokenRegex(from));
    const next = result.replace(regex, to);
    if (next !== result) {
      result = next;
      candidates = null;
    }
  }
  return result;
}

// The sequential reference algorithm; fallback for inputs the fast path does not handle.
function applyRenamePairsReference(content: string, pairs: Array<[string, string]>): string {
  let result = content;
  for (const [from, to] of pairs) {
    if (from === to) continue; // no-op pair
    if (result.includes(from)) {
      result = rewritePathToken(result, from, to);
    }
  }
  return result;
}

/**
 * Replace complete boundary-delimited occurrences of `from` in content with `to`.
 * Boundaries: string start/end, whitespace, quotes, backticks, parens, brackets, or
 * a preceding path separator `/`. A preceding `-` or alphanumeric is NOT a boundary
 * (so `my-workflows/` must NOT match). FR-ARCH-0037.
 *
 * Two negative lookbehinds are combined:
 *   1. (?<!\.[A-Za-z][A-Za-z0-9_-]*\/) — rejects matches preceded by a dot-directory
 *      segment such as `.windsurf/`, `.cursor/`, `.github/`. These are IDE-native filesystem
 *      paths in configure guides and must never be rewritten. Only Rosetta plugin-internal
 *      bare path tokens (e.g. `workflows/coding-flow.md`) should be rewritten.
 *   2. (?<![A-Za-z0-9_-]) — existing word-boundary guard: not preceded by alphanumeric,
 *      underscore, or hyphen.
 */
function rewritePathToken(content: string, from: string, to: string): string {
  // Block dot-directory prefixes (.windsurf/, .cursor/, .github/, etc.) AND word-like prefixes
  return content.replace(pathTokenRegex(from), to);
}
