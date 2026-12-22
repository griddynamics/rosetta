import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AgentProfile } from '../../config/schema';
import { expandHome } from '../../shared/paths';
import { minimatch } from '../minimatch';

/**
 * Computed-fallback transcript path for the `claude-code` adapter (§10.1).
 *
 * Claude persists a session transcript at
 *   `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl`
 * where `<encoded-cwd>` is the session's REALPATH-resolved cwd with every `/`
 * replaced by `-`. macOS temp dirs resolve through `/private` (e.g. `/var/folders/…`
 * → `/private/var/folders/…`), so the realpath step is load-bearing — a raw
 * (unresolved) cwd would encode to the wrong directory and the fallback would miss.
 *
 * This is the fallback ONLY: the `SessionStart` payload's `transcript_path` is
 * authoritative (see `ClaudeCodeAdapter.locateTranscript`). It exists so a trial can
 * still find its transcript if the ctrl file never appeared.
 */

/** Encode a cwd the way Claude names its `projects/<dir>` folder: realpath, `/`→`-`. */
export function encodeCwd(cwd: string): string {
  let resolved = cwd;
  try {
    resolved = realpathSync(cwd);
  } catch {
    // Path may not exist yet (or is inaccessible) — fall back to the raw path so the
    // encoding is still deterministic; the `/private` case only matters once the dir
    // exists, at which point realpath succeeds.
  }
  return resolved.replace(/\//g, '-');
}

/**
 * Effective Claude config directory, respecting the same envRemove/envSet order as launch.
 * A relative directory is resolved against the agent's workspace when it is available.
 */
export function claudeConfigDir(profile: AgentProfile): string {
  const configured = profile.envSet?.CLAUDE_CONFIG_DIR;
  if (configured !== undefined) return configured ? expandHome(configured) : join(homedir(), '.claude');
  const removed = profile.envRemove.some((pattern) => minimatch('CLAUDE_CONFIG_DIR', pattern));
  return (!removed && process.env.CLAUDE_CONFIG_DIR) || join(homedir(), '.claude');
}

/** Compute the session transcript in the configured Claude profile (§10.1 fallback). */
export function computeTranscriptPath(home: string, cwd: string, sessionId: string, configDir = join(home, '.claude')): string {
  return join(resolve(cwd, configDir), 'projects', encodeCwd(cwd), `${sessionId}.jsonl`);
}

/** Convenience overload using the current user's home. */
export function computeTranscriptPathForCwd(cwd: string, sessionId: string): string {
  return computeTranscriptPath(homedir(), cwd, sessionId);
}
