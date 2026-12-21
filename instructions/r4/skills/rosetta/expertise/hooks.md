# Diagnose event delivery

Only for requested hook work. Prefer a check or explicit command when the user can choose when to run it. Do not register a hook during ordinary setup.

Trace a synthetic event through the host, registration, matcher, adapter, handler and returned effect. Verify the installed version, plugin root, trust settings, event spelling, stdin shape, timeout, output schema and exit semantics. Compare one matching and one near-miss event. Test invalid input, a path containing spaces, absent tools and duplicate delivery. Keep output bounded, avoid secrets and prevent recursive triggers. Check behavior in a fresh session. Registration alone proves nothing.

For Rosetta's r3 hook source specifically, verify the current build manifest. Top-level TypeScript entries under src/hooks/src/hooks need defineHook and runAsCli. The non-recursive build skips nested helpers. Put shared helpers under runtime. For a new semantic kind align TOOL_KINDS, each IDE row and pattern lookup, handler toolKinds and the source template matcher. Check platform exclusions and event variants. An accepted matcher can still drop an unmapped kind. Regenerate through the project build only within scope. Compare the emitted registration and bundle location with the actual host invocation.

Distinguish a hint from a real deny. Prove an intended block using a harmless fixture and verify no side effect occurred. Document failure behavior and how to disable only the new registration. Never weaken a host safeguard to get a passing test.
