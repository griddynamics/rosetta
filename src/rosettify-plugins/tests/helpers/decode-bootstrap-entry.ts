// Test helper — decodes bootstrap hook entries back to the JSON payload they embed, so guards
// assert on parsed structure (hookSpecificOutput.hookEventName), never on substrings of the body.
// Bash payloads are `printf '%s' '<json>'` (single quote written as '\'' inside) for document
// entries, and `printf '%s' "<json with \" escapes>"` for plugin-root entries. PowerShell document
// entries are `Write-Output '<json>'` with '' for a single quote.
// Shell-unquote FIRST, then JSON.parse: Copilot payloads carry \" inside the single quotes, which
// are JSON escapes, not shell escapes, and must survive the unquote untouched.

export interface BootstrapPayload {
  additionalContext?: string;
  hookSpecificOutput?: { hookEventName?: string; additionalContext?: string };
  [key: string]: unknown;
}

/** Shell-unquote the first `printf '%s' <quoted>` in a bash command and return the raw text. */
export function shellUnquotePrintf(cmd: string): string {
  const marker = "printf '%s' ";
  const start = cmd.indexOf(marker);
  if (start < 0) throw new Error(`no printf in command: ${cmd.slice(0, 80)}`);
  let i = start + marker.length;
  const quote = cmd[i++];
  let out = '';
  if (quote === "'") {
    for (; i < cmd.length; i++) {
      if (cmd.startsWith("'\\''", i)) {
        out += "'";
        i += 3;
      } else if (cmd[i] === "'") {
        return out;
      } else {
        out += cmd[i];
      }
    }
  } else if (quote === '"') {
    for (; i < cmd.length; i++) {
      if (cmd[i] === '\\') {
        const next = cmd[i + 1];
        if (next === '"' || next === '\\' || next === '`' || next === '$') {
          out += next;
          i++;
        } else {
          out += '\\'; // bash keeps the backslash before any other character
        }
      } else if (cmd[i] === '"') {
        return out;
      } else {
        out += cmd[i];
      }
    }
  } else {
    throw new Error(`unexpected quote ${quote}`);
  }
  throw new Error('unterminated quoting');
}

export function decodeBashPayload(cmd: string): BootstrapPayload {
  return JSON.parse(shellUnquotePrintf(cmd)) as BootstrapPayload;
}

/** PowerShell document entry: `Write-Output '<json>'`, '' is a single quote. */
export function decodePsDocPayload(cmd: string): BootstrapPayload {
  const m = /^Write-Output '([\s\S]*)'$/.exec(cmd);
  if (!m) throw new Error(`not a Write-Output document entry: ${cmd.slice(0, 80)}`);
  return JSON.parse(m[1].replace(/''/g, "'")) as BootstrapPayload;
}

export interface BootstrapHookEntry {
  command?: string;
  bash?: string;
  powershell?: string;
  [key: string]: unknown;
}

/** Entries of a joined payload string (the value of a bootstrap context key). */
export function parseEntries(payload: string): BootstrapHookEntry[] {
  return JSON.parse(`[${payload}]`) as BootstrapHookEntry[];
}

/** Decode the bash/command side of an entry; Copilot uses `bash`, Claude and Codex `command`. */
export function decodeEntry(entry: BootstrapHookEntry): BootstrapPayload {
  return decodeBashPayload((entry.bash ?? entry.command) as string);
}
