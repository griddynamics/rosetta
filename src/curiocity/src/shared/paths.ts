import { homedir } from 'node:os';

/**
 * Expand a leading home reference in a config path: `~`, `~/…`, `$HOME`, `$HOME/…`,
 * `${HOME}`, `${HOME}/…`. Anything else (including `~user`) is returned unchanged.
 * Config files are JSON, so no shell ever expands these for us.
 */
export function expandHome(p: string, home: string = homedir()): string {
  for (const prefix of ['~', '$HOME', '${HOME}']) {
    if (p === prefix) return home;
    if (p.startsWith(`${prefix}/`)) return home + p.slice(prefix.length);
  }
  return p;
}
