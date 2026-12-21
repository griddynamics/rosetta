# Cross-project parity

Keep separate inventories for legacy sources, reference implementations and targets. Reconcile any existing interface catalogs, project specs, mappings and unresolved work. Verify source and target revisions. Treat reference optimizations and edge cases as constraints to evaluate. Leave reference projects untouched.

Group related types by responsibility. Trace at least through the next consumer to its effect, including local proxies, dependency injection bindings, callbacks and serialization adapters. Record direction and data at each boundary. A proxy may silently translate timeout, null and exception semantics. Check both ends of each cross-project link.

Maintain a compact mapping per contract.

| Source evidence | Target decision | Decisive check |
|---|---|---|
| Caller omits an optional argument | Preserve the original default | Compile an unchanged consumer and compare output |
| Legacy serializer distinguishes absent from null | Preserve both wire forms | Replay both fixtures and compare bytes where exactness matters |
| Proxy retries after timeout | Preserve ownership of retries | Verify attempt count and downstream effects |

Include names, parameter modes, constructors, overloads, enum values, ordering, precision, timing, async cancellation, exception types and data compatibility where applicable. Audit mappings in both directions for omissions and invented behavior. Hold incompatible or ambiguous changes for decision.

Measure baseline tests and coverage per project. Exercise uncovered critical paths against the original using realistic synthetic inputs. Default to at least 80% per affected project unless governed otherwise. Compare latency and resource use under equivalent conditions when optimizations matter.

Size batches by source and target content to compare, including tests, rather than file counts. Track partial files and unresolved links at handoff. Recheck changed assumptions across all affected specs, builds and consumers. Distinguish an intentional approved difference from an unexplained mismatch.
