// FR-ARCH-0049, FR-COPY-0080, FR-COPY-0081, FR-COPY-0090 — RegExp escaping for literal text in a pattern built at run time

/**
 * Escape every RegExp metacharacter in `s`, so a pattern built from it matches `s` literally.
 * Callers build patterns from data: reference paths (pluginRewriteReferences), phase file names
 * (fileWorkflowToSkill) and frontmatter keys (reduceFrontmatterToKeys).
 */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
