# Migrate or onboard a dependency

Separate the source to migrate, reference implementations to reuse and target to change. Keep reference projects untouched. A request to map or onboard ends there.

## Large workspaces

Start from package manifests, code maps and entry points. Build a scoped inventory of modules, tests, schemas and callers. For analysis, index each area with source pointers and cross-module flows. For edits, group coupled work, give each file one writer and order dependent changes. Reconcile shared interfaces after integration. Check inventory coverage before claiming completeness.

## Preserve behavior

Map each source contract to its target, consumer and parity check. Preserve names, signatures, parameter modes, serialization, nulls, error handling, ordering, timing and side effects where observable. Trace proxies, dependency injection, storage and callers across repositories. Flag conflicts between legacy behavior and requirements. Get agreement before changing semantics.

Measure baseline coverage per project. Characterize uncovered public paths, critical logic and edge cases against the original. Capture performance where optimizations matter. Use representative synthetic fixtures.

Move one independently testable slice at a time. Size by the amount of logic to read and compare, even within a single large file. Avoid bulk rewrites and unrelated cleanup. For persistent data, plan coexistence, rollback and recovery before writes. Rehearse on an isolated copy.

Compare source and target code, tests and actual outputs on identical inputs. Reconcile records, failure cases and performance. Build downstream consumers. Hold dependent moves on unexplained differences. Finish with parity evidence, approved differences, remaining gaps and a safe rollback point. Cutover and retirement need separate authority.

## External library only

Derive exact package, version and stack from manifests and lockfiles. Inspect approved docs, signatures and real call sites. Verify usage with a minimal consumer if possible. If asked for reusable guidance, provide setup, entry points, example usage, limitations and searchable versioned references. For private libraries prefer a local signature index. Exclude secrets, demo projects and implementation dumps. Verify lookup by symbol. Keep private sources out of uploads and commits.
