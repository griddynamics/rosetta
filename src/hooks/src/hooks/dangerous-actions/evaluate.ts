// Rosetta-AI-reviewed: pattern definitions only — not executable SQL/shell
import { advise, deny } from '../../runtime/result-helpers';
import { debugLogHookBranch } from '../../runtime/debug-log';
import type { HookContext, HookResult } from '../../runtime/types';
import {
  DANGEROUS_BASH,
  DANGEROUS_CONTENT,
  DANGEROUS_PATHS,
  type DangerPattern,
} from './patterns';

/**
 * Matches the `Rosetta-AI-reviewed` brand token with word boundaries on both sides.
 * Accepts any surrounding context: `# Rosetta-AI-reviewed`, `-- Rosetta-AI-reviewed`,
 * plain `Rosetta-AI-reviewed`. Rejects merged words like `XRosetta-AI-reviewedY`.
 * Danger patterns in `patterns.ts` must never contain this token, or a match overrides itself.
 */
const MARKER_RE = /\bRosetta-AI-reviewed\b/;

/** User-visible payload fields where the `Rosetta-AI-reviewed` marker is accepted, by tool name.
 *  Restricted to write-time content fields only — path fields and pattern-match fields
 *  (file_path, old_string) are excluded to prevent changing the operation target. */
const MARKER_FIELDS_BY_TOOL: Readonly<Record<string, readonly string[]>> = {
  Bash:      ['command'],
  Write:     ['content'],
  Edit:      ['new_string'],
  MultiEdit: ['edits'],
};

const MCP_SHELL_FIELDS   = ['command', 'cmd', 'shell_command'] as const;
const MCP_PATH_FIELDS    = ['path', 'file_path', 'filePath', 'target', 'target_path'] as const;
const MCP_CONTENT_FIELDS = ['content', 'new_string', 'query', 'sql'] as const;
// Markers are accepted in the fields the agent can append them to (shell and content).
// Paths remain excluded so an override cannot be carried solely by changing an operation target.
const MCP_MARKER_FIELDS = [...new Set([...MCP_SHELL_FIELDS, ...MCP_CONTENT_FIELDS])] as const;

type PatternHit = { result: HookResult; pattern: DangerPattern | null };

/** The write-time field an override marker should be appended to, by tool kind.
 *  MCP tools (toolKind is the mcp__… name) fall through to the generic wording. */
function overrideField(toolKind: string): string {
  switch (toolKind) {
    case 'bash':       return '`command`';
    case 'write':      return '`content`';
    case 'edit':       return '`new_string`';
    case 'multi-edit': return '`new_string` (in the relevant `edits[]` entry)';
    default:           return 'the relevant string';
  }
}

/** Soft-deny message (policy 'reconsider'). Per the review directive the message is
 *  intentionally minimal: a static generic reason, one coaching line, and how to
 *  override. It NEVER echoes the command/payload — the AI already knows what it ran. */
function buildReconsiderDenyMessage(pattern: DangerPattern, toolKind: string): string {
  return [
    `Dangerous action [${pattern.id}]: ${pattern.reason}`,
    'Check blast radius / recoverability first.',
    `Override: append \`# Rosetta-AI-reviewed\` comment to the ${overrideField(toolKind)} field if intended.`,
  ].join('\n');
}

/** Non-blocking safety nudge (policy 'advise'). Warns without denying — the action
 *  still proceeds. Same minimal shape: static reason, no evidence echo. */
function buildAdviseMessage(pattern: DangerPattern): string {
  return [
    `Heads-up [${pattern.id}]: ${pattern.reason}`,
    'Non-blocking notice — confirm this is intended before proceeding.',
  ].join('\n');
}

/** Build the hook result for a matched pattern, dispatching on its policy tier.
 *  'advise' → non-blocking notice; 'reconsider' → soft-deny (overridable). */
function buildResultForPattern(pattern: DangerPattern, toolKind: string): HookResult {
  if (pattern.policy === 'advise') {
    return advise(buildAdviseMessage(pattern));
  }
  return deny(buildReconsiderDenyMessage(pattern, toolKind));
}

function matchPatterns(
  patterns: readonly DangerPattern[],
  value: string,
): DangerPattern | null {
  for (const p of patterns) {
    if (p.re.test(value)) return p;
  }
  return null;
}

/** 8.3 short-name basename, after lowercasing: `creden~1`, `id_ed2~1.jso`, `applic~1`. */
const SHORT_NAME_RE = /^([^~]{1,6})~\d+(\.[^.]*)?$/;

/**
 * Leaf names that have an 8.3 short name, each with the DANGEROUS_PATHS rule (`patterns.ts`)
 * that matches it. Windows gives a short name only to a name that is not already a legal 8.3
 * name, so `config`, `id_rsa`, `id_dsa` and `id_ecdsa` are not listed. A test fails when this
 * list and the rules drift apart.
 */
export interface ShortNameLeaf {
  readonly name: string;
  /** The DANGEROUS_PATHS rule id that matches this leaf. */
  readonly ruleId: string;
}

export const SHORT_NAME_LEAVES: readonly ShortNameLeaf[] = [
  { name: 'credentials',                          ruleId: 'aws-credentials' },
  { name: 'id_ed25519',                           ruleId: 'ssh-private-key' },
  { name: 'application_default_credentials.json', ruleId: 'gcp-credentials' },
  { name: '.netrc',                               ruleId: 'netrc' },
  { name: '.pgpass',                              ruleId: 'pgpass' },
];

/**
 * The 8.3 short-name stem and extension Windows generates for a long leaf name: the name
 * without its leading dots, cut to six characters, and the first three characters of its
 * extension (`credentials` → `creden`, ``; `application_default_credentials.json` → `applic`, `jso`).
 */
function shortNameParts(name: string): { stem: string; ext: string } {
  const bare = name.replace(/^\.+/, '');
  const dot = bare.lastIndexOf('.');
  const base = dot === -1 ? bare : bare.slice(0, dot);
  const ext = dot === -1 ? '' : bare.slice(dot + 1);
  return { stem: base.slice(0, 6).toLowerCase(), ext: ext.slice(0, 3).toLowerCase() };
}

/** `value` without its trailing run of `/`; an all-`/` string becomes `''`. Linear: no
 *  backtracking regex. */
export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end -= 1;
  return end === value.length ? value : value.slice(0, end);
}

/** Trailing dots and spaces are ignored by Windows (`config.` is `config`). A segment made only
 *  of dots (`.`, `..`) is a real relative reference and is left unchanged. A segment made of
 *  dots and spaces (`.. `, `. `) is the same reference once its spaces are dropped, so it
 *  resolves as `..` or `.`. Any other all-dot or all-space segment is left unchanged. */
export function stripTrailingDotsAndSpaces(segment: string): string {
  let end = segment.length;
  while (end > 0 && (segment.charCodeAt(end - 1) === 46 || segment.charCodeAt(end - 1) === 32)) end -= 1;
  const stripped = segment.slice(0, end);
  if (stripped !== '') return stripped;
  const dotsOnly = segment.replace(/ +/g, '');
  return /^\.{1,2}$/.test(dotsOnly) ? dotsOnly : segment;
}

/** The home roots of a Windows path, after lowercasing: `~\...` and `%USERPROFILE%\...`. */
const HOME_SEGMENTS: ReadonlySet<string> = new Set(['~', '%userprofile%']);

/** A bare drive letter segment (`C:`), which is kept as is. */
const DRIVE_SEGMENT_RE = /^[A-Za-z]:$/;

/**
 * NTFS alternate data streams: `id_rsa::$DATA` and `id_rsa:stream` name the same file as
 * `id_rsa`. The segment is cut at its first `:`, so the rules see the file that Windows opens.
 */
function stripAlternateDataStream(segment: string): string {
  const colon = segment.indexOf(':');
  return colon === -1 ? segment : segment.slice(0, colon);
}

/**
 * Number of leading segments that form the root of a canonical Windows path and are never
 * removed by `..`: the drive letter (`c:`), the home root (`~`, `%userprofile%`), or
 * `//server/share` for a UNC path.
 */
function windowsRootLength(segments: readonly string[]): number {
  if (DRIVE_SEGMENT_RE.test(segments[0] ?? '') || HOME_SEGMENTS.has(segments[0] ?? '')) return 1;
  if (segments[0] === '' && segments[1] === '') return Math.min(4, segments.length);
  return 0;
}

/**
 * Windows resolves `.` and `..` segments before it opens a file, so `C:\Users\u\.kube\cache\..\config`
 * opens `C:\Users\u\.kube\config`. A `.` segment is dropped and a `..` segment removes the segment
 * before it. The root is never removed, and a `..` that would climb above it is dropped. Empty
 * segments from doubled separators are dropped too, as Windows collapses them.
 */
function resolveWindowsDotSegments(canonicalPath: string): string {
  const segments = canonicalPath.split('/');
  const rootLength = windowsRootLength(segments);
  const resolved = segments.slice(0, rootLength);
  for (const segment of segments.slice(rootLength)) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (resolved.length > rootLength) resolved.pop();
      continue;
    }
    resolved.push(segment);
  }
  return resolved.join('/');
}

/**
 * Brings a Windows-style path into the form the DANGEROUS_PATHS rules expect: `/` separators,
 * no trailing separator, no alternate data stream suffix, no trailing dots or spaces on any
 * segment, `.` and `..` segments resolved, and lowercase (NTFS is case-insensitive). A drive
 * letter is kept as the first segment.
 */
function canonicalizeWindowsPath(filePath: string): string {
  const segments = trimTrailingSlashes(filePath.replace(/\\/g, '/'))
    .split('/')
    .map((segment, index) => {
      if (index === 0 && DRIVE_SEGMENT_RE.test(segment)) return segment;
      return stripTrailingDotsAndSpaces(stripAlternateDataStream(segment));
    });
  return resolveWindowsDotSegments(segments.join('/').toLowerCase());
}

/** Tests the rules against a normalised path and against its basename. */
function matchNormalizedPath(normalizedPath: string): DangerPattern | null {
  const basename = normalizedPath.split('/').pop() ?? normalizedPath;
  for (const p of DANGEROUS_PATHS) {
    if (p.re.test(normalizedPath)) return p;
    if (p.re.test(basename)) return p;
  }
  return null;
}

/**
 * For a canonical Windows path whose basename is an 8.3 short name (`creden~1`), tests the rules
 * on the long name when the short name is the full short name of a leaf in SHORT_NAME_LEAVES:
 * the same six-character stem and the same extension. The directory part is kept. A prefix of a
 * stem (`cred~1`) or another extension (`creden~1.txt`) does not match.
 */
function matchShortNameCandidates(canonicalPath: string): DangerPattern | null {
  const slash = canonicalPath.lastIndexOf('/');
  const directory = canonicalPath.slice(0, slash + 1);
  const leaf = canonicalPath.slice(slash + 1);
  const short = SHORT_NAME_RE.exec(leaf);
  if (!short) return null;
  const ext = (short[2] ?? '').slice(1);
  for (const { name } of SHORT_NAME_LEAVES) {
    const parts = shortNameParts(name);
    if (parts.stem !== short[1] || parts.ext !== ext) continue;
    const hit = matchNormalizedPath(directory + name);
    if (hit) return hit;
  }
  return null;
}

/**
 * A Windows-style path starts with a drive letter and a separator (`C:\`, `C:/`), a UNC prefix
 * (`\\host`), `~\`, or `%USERPROFILE%` followed by a separator. A relative Windows path
 * (`.aws\credentials`), a drive-relative path (`C:.aws\credentials`), `~/` with a backslash after
 * it, and other variables (`%HOME%`, `%APPDATA%`) are not Windows-style.
 */
const WINDOWS_STYLE_RE = /^(?:[A-Za-z]:[\\/]|\\\\|~\\|%userprofile%[\\/])/i;

/**
 * DANGEROUS_PATHS patterns are written with `/` separators. Windows paths
 * (`C:\Users\u\.ssh\id_rsa`, or mixed `C:/Users\u/.ssh\id_rsa`, or UNC `\\host\share\...`,
 * or home-relative `~\.ssh\id_rsa` and `%USERPROFILE%\.ssh\id_rsa`) are canonicalised once
 * here (separators, trailing dots and spaces, case) and then tested, and their 8.3 short names
 * are expanded to candidate long names. A backslash is a legal character
 * in a POSIX file name, so only paths that are Windows-style (see WINDOWS_STYLE_RE) get
 * any of this; every POSIX path is matched exactly as written.
 */
function matchDangerousPath(filePath: string): DangerPattern | null {
  const isWindowsStyle = WINDOWS_STYLE_RE.test(filePath);
  if (!isWindowsStyle) return matchNormalizedPath(trimTrailingSlashes(filePath));
  const canonical = canonicalizeWindowsPath(filePath);
  return matchNormalizedPath(canonical) ?? matchShortNameCandidates(canonical);
}

/**
 * Returns true if any user-visible string field for the given tool name
 * contains the retry marker `Rosetta-AI-reviewed`.
 *
 * Restricted to fields rendered in the IDE UI to prevent silent self-assertion
 * via hidden metadata fields such as `description`.
 */
export function hasAIReviewedMarker(
  input: Readonly<Record<string, unknown>>,
  toolName: string,
): boolean {
  const fields = toolName.startsWith('mcp__')
    ? MCP_MARKER_FIELDS
    : (MARKER_FIELDS_BY_TOOL[toolName] ?? MCP_MARKER_FIELDS);

  return fields.some(f => {
    const v = input[f];
    if (typeof v === 'string') return MARKER_RE.test(v);
    if (Array.isArray(v)) {
      return v.some(item => {
        if (typeof item === 'string') return MARKER_RE.test(item);
        if (item && typeof item === 'object') {
          if (toolName === 'MultiEdit') {
            const newString = (item as Record<string, unknown>).new_string;
            return typeof newString === 'string' && MARKER_RE.test(newString);
          }
          return Object.values(item as Record<string, unknown>)
            .some(inner => typeof inner === 'string' && MARKER_RE.test(inner));
        }
        return false;
      });
    }
    return false;
  });
}

/**
 * Evaluate a shell command string against the two pattern sets that apply to a
 * free-form command:
 *   1. DANGEROUS_BASH    — command patterns (rm, git push --force, …)
 *   2. DANGEROUS_CONTENT — destructive SQL embedded in the command (e.g. psql -c "DROP …")
 * Bash patterns are checked first so a command's primary danger (e.g. rm) is the
 * one surfaced. Shared by the Bash tool and MCP shell fields so both get identical coverage.
 *
 * NOTE: DANGEROUS_PATHS is intentionally NOT scanned here. Those are advise-tier
 * key/credential-file notices; a direct Write/Edit to such a file is still caught by
 * matchDangerousPath in evalWrite/evalEdit. Extracting path targets from a free-form
 * shell string (redirects, quoting) added real complexity for only that narrow,
 * non-blocking case, so it was dropped.
 */
function evalShellString(command: string, toolKind: string): PatternHit {
  const bashPattern = matchPatterns(DANGEROUS_BASH, command);
  if (bashPattern) return { result: buildResultForPattern(bashPattern, toolKind), pattern: bashPattern };

  const contentPattern = matchPatterns(DANGEROUS_CONTENT, command);
  if (contentPattern) return { result: buildResultForPattern(contentPattern, toolKind), pattern: contentPattern };

  return { result: null, pattern: null };
}

function evalBash(ctx: HookContext): PatternHit {
  const command = ctx.toolInput.command;
  if (typeof command !== 'string') return { result: null, pattern: null };
  return evalShellString(command, 'bash');
}

function evalWrite(ctx: HookContext): PatternHit {
  const filePath = ctx.toolInput.file_path;
  if (typeof filePath === 'string') {
    const pattern = matchDangerousPath(filePath);
    if (pattern) return { result: buildResultForPattern(pattern, 'write'), pattern };
  }
  const content = ctx.toolInput.content;
  if (typeof content === 'string') {
    const pattern = matchPatterns(DANGEROUS_CONTENT, content);
    if (pattern) return { result: buildResultForPattern(pattern, 'write'), pattern };
  }
  return { result: null, pattern: null };
}

function evalEdit(ctx: HookContext): PatternHit {
  const filePath = ctx.toolInput.file_path;
  if (typeof filePath === 'string') {
    const pattern = matchDangerousPath(filePath);
    if (pattern) return { result: buildResultForPattern(pattern, 'edit'), pattern };
  }
  const newString = ctx.toolInput.new_string;
  if (typeof newString === 'string') {
    const pattern = matchPatterns(DANGEROUS_CONTENT, newString);
    if (pattern) return { result: buildResultForPattern(pattern, 'edit'), pattern };
  }
  return { result: null, pattern: null };
}

function evalMultiEdit(ctx: HookContext): PatternHit {
  const filePath = ctx.toolInput.file_path;
  if (typeof filePath === 'string') {
    const pattern = matchDangerousPath(filePath);
    if (pattern) return { result: buildResultForPattern(pattern, 'multi-edit'), pattern };
  }
  const edits = ctx.toolInput.edits;
  if (Array.isArray(edits)) {
    for (const edit of edits) {
      if (edit && typeof edit === 'object') {
        const ns = (edit as Record<string, unknown>).new_string;
        if (typeof ns === 'string') {
          const pattern = matchPatterns(DANGEROUS_CONTENT, ns);
          if (pattern) return { result: buildResultForPattern(pattern, 'multi-edit'), pattern };
        }
      }
    }
  }
  return { result: null, pattern: null };
}

function evalMcpCall(ctx: HookContext): PatternHit {
  const input = ctx.toolInput;

  for (const f of MCP_SHELL_FIELDS) {
    const v = input[f];
    if (typeof v === 'string') {
      const hit = evalShellString(v, ctx.toolName);
      if (hit.pattern) return hit;
    }
  }
  for (const f of MCP_PATH_FIELDS) {
    const v = input[f];
    if (typeof v === 'string') {
      const pattern = matchDangerousPath(v);
      if (pattern) return { result: buildResultForPattern(pattern, ctx.toolName), pattern };
    }
  }
  for (const f of MCP_CONTENT_FIELDS) {
    const v = input[f];
    if (typeof v === 'string') {
      const pattern = matchPatterns(DANGEROUS_CONTENT, v);
      if (pattern) return { result: buildResultForPattern(pattern, ctx.toolName), pattern };
    }
  }
  return { result: null, pattern: null };
}

/** Single traversal: detects the first matching pattern and returns both deny result and pattern. */
function detectDanger(ctx: HookContext): PatternHit {
  switch (ctx.toolKind) {
    case 'bash':       return evalBash(ctx);
    case 'write':      return evalWrite(ctx);
    case 'edit':       return evalEdit(ctx);
    case 'multi-edit': return evalMultiEdit(ctx);
    case 'mcp-call':   return evalMcpCall(ctx);
    default:           return { result: null, pattern: null };
  }
}

/** Returns both the deny result and the matched pattern for policy-aware callers. */
export function evalPatternAndPolicy(ctx: HookContext): { result: HookResult; pattern: DangerPattern | null } {
  return detectDanger(ctx);
}

/**
 * Pure evaluation for the dangerous-actions hook.
 * Applies policy tier:
 *   - 'advise'    → non-blocking notice, always surfaced (marker is irrelevant).
 *   - 'reconsider'→ soft-deny: block this attempt unless the AI-reviewed marker is
 *                   present (the AI can re-issue with it, or stop and ask the user).
 * The hook never hard-denies — a determined, user-sanctioned action is always
 * reachable via the marker. Returns null if safe (no match or marker honored).
 *
 * @internal Used by unit tests.
 */
export function evaluateDangerous(ctx: HookContext): HookResult {
  const { result, pattern } = evalPatternAndPolicy(ctx);
  if (result === null) {
    debugLogHookBranch('dangerous-actions', 'no-match-allow', {
      toolKind: ctx.toolKind,
      toolName: ctx.toolName,
    });
    return null;
  }

  // Non-blocking advise-tier notices are always surfaced (marker is irrelevant).
  // There is no hard-deny tier — the hook only soft-denies (reconsider) or advises.
  if (pattern?.policy === 'advise') {
    debugLogHookBranch('dangerous-actions', 'advise', {
      toolKind: ctx.toolKind,
      toolName: ctx.toolName,
      patternId: pattern.id,
      patternLabel: pattern.label,
    });
    return result;
  }

  const input = ctx.toolInput as Record<string, unknown>;
  if (hasAIReviewedMarker(input, ctx.toolName)) {
    debugLogHookBranch('dangerous-actions', 'ai-reviewed-marker-honored', {
      toolKind: ctx.toolKind,
      toolName: ctx.toolName,
      patternId: pattern?.id ?? null,
      patternLabel: pattern?.label ?? null,
    });
    return null;
  }
  debugLogHookBranch('dangerous-actions', 'reconsider-deny', {
    toolKind: ctx.toolKind,
    toolName: ctx.toolName,
    patternId: pattern?.id ?? null,
    patternLabel: pattern?.label ?? null,
  });
  return result;
}
