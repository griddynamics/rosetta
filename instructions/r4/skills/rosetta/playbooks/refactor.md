# Change structure safely

Agree which behavior must remain stable. Apply [change](../references/change.md) and for infrastructure [infrastructure controls](../expertise/eng-infrastructure.md). Use [modernization](modernize.md) for migrations across systems or runtimes.

- Trace public callers, generated bindings, configuration keys and implicit consumers such as serializers. Use [mapping](../expertise/eng-codemap.md) when ownership crosses modules.
- Capture representative output, exceptions and side effects before edits. For stateful code use [scenario tests](../expertise/eng-scenarios.md). Separate desired behavior changes into their own scope.
- Move one responsibility. Compile consumers and compare the same inputs. A difference sends you back to the original behavior. If a suspected defect emerges, show it separately before changing the contract.
- Remove superseded code only once consumers and fallback paths are accounted for. Check for stale imports, registration, documentation and duplicate implementations.

Finish with evidence of preserved behavior and a concrete simplification such as eliminating conflicting sources of truth. Disclose untested consumers.
