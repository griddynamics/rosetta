// FR-HOOK-0010, FR-HOOK-0005, FR-HOOK-0007, FR-ARCH-0005 — bootstrap hook event names.
// Leaf module: imports nothing. The ONLY place in src/ that holds the event-name literals.
// Event names travel as VALUES (closure-bound in each assembler); no code branches on them.

export type BootstrapHookEvent = 'SessionStart' | 'SubagentStart';

export const SESSION_START_EVENT: BootstrapHookEvent = 'SessionStart';
export const SUBAGENT_START_EVENT: BootstrapHookEvent = 'SubagentStart';
