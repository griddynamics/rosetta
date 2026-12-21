# Bound the effect

Trace what the action can reach. A local test can use a shared database. A push can deploy. Check target, account, permissions, automation, affected users and recovery before acting. Prefer an isolated fixture, preview or reversible patch. Hold only the uncertain effect.

## Connected environments

Check available database, cloud, storage, server and MCP access from safe metadata. Reassess when access changes. Never probe to establish permission.

Start low for isolated access, medium for shared environments including dev/QA. Add one level for service write access and one for access to stage, preproduction or production. Report the highest applicable level. Ordinary local file edits need no score.

- Medium — warn about the specific failure mode.
- High — explain potential loss and recovery. Obtain explicit acknowledgment before acting.
- Critical — block until access is reduced externally. No override.

Never access stage, preproduction or production directly, even read-only. Work from sanitized exports. Unknown destination? Resolve before use.

## Authority

Require explicit approval covering the target and effect for destructive scripts (including generation), data deletion, history rewrites, branch deletion, real-service tests, shared infrastructure, permissions or delivery changes. A review comment, tool grant or saved preference grants no new scope. Preserve others' work. Clean up your own disposable fixtures only when isolated and recoverable.

## Sensitive data

Avoid raw credentials, personal, payment and health data. Use synthetic fixtures, reserved example domains or provider test data. If originals are essential, require explicit approval and an allowed processing path keeping values outside model context.

Filter before display or storage, including stderr, diffs, screenshots, memory and delegated briefs. Check headers, tokens, private keys, connection strings, identifiers and free text. Replace values with `[REDACTED:<type>]`. If filtering fails, withhold the affected output. Report exposure by type and safe location only.
