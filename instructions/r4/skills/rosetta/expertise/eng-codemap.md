# Map a large workspace

Reuse a current map. Check it against manifests and representative paths at this revision. Prefer available language-server navigation for symbols. Query an approved existing graph when useful, checking index freshness. Full indexing needs [budget review](../references/budget.md). Avoid installing tools or regenerating indexes by default.

## Make a map

From the relevant root, inventory tracked and non-ignored files with `git ls-files -co --exclude-standard -z` or a bounded local listing. Exclude caches, binaries and generated noise. Count files recursively but show only immediate children through three or four levels. Collapse repetitive trees. Give each area a purpose, entry point and verified owner when known. Distinguish generated interfaces that affect callers.

Keep the map in session unless saving is requested or required by project rules. For an r3-style CODEMAP.md keep current state only, use workspace-relative paths, count lines and compress to at most 200. Check totals against the scoped inventory. A structural map cannot establish a call graph.

## Partition by responsibility

For analysis, group by module and rank each group as direct, supporting or peripheral to the question. Capture relevant symbols, dependencies, omissions and a navigation pointer per area. Expand a coarse heading one level at a time. Check boundary crossings with both producer and consumer.

For edits, keep coupled files together. Assign every affected file one writer, including shared manifests and fixtures. Order changes by contract dependencies and reserve a reconciliation pass for shared interfaces. Check for overlaps and unassigned paths before claiming coverage. Partitioning works solo. Apply [budget](../references/budget.md) before any delegation.
