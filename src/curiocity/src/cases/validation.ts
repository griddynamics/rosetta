import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { caseConfigSchema } from '../config/schema';
import { expandHome } from '../shared/paths';
import type { CaseDefinition } from './types';

/**
 * Case validation (§8). A subfolder is a valid, runnable case ONLY when all five
 * files are present AND `config.json` parses and validates. Anything else yields a
 * skip reason (surfaced by `curiocity validate`). A case with a fixed workspace
 * (`config.workspace.path`) needs no `src.zip`; its path must be an existing directory.
 */
export const REQUIRED_FILES = [
  'prompt.md',
  'config.json',
  'qna.md',
  'evaluation.md',
  'src.zip',
] as const;

export type ValidateCaseResult =
  | { ok: true; case: CaseDefinition }
  | { ok: false; reason: string };

/** Best-effort read of `config.json`'s `workspace` field (before full validation). */
function declaresWorkspace(dir: string): boolean {
  try {
    const raw = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) as { workspace?: unknown };
    return raw.workspace !== undefined;
  } catch {
    return false;
  }
}

export function validateCase(dir: string, name: string): ValidateCaseResult {
  const missing = REQUIRED_FILES.filter((f) => f !== 'src.zip' && !existsSync(join(dir, f)));
  if (missing.length > 0) {
    if (!existsSync(join(dir, 'src.zip')) && !declaresWorkspace(dir)) missing.push('src.zip');
    return { ok: false, reason: `missing files: ${missing.join(', ')}` };
  }

  let rawConfig: unknown;
  try {
    rawConfig = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
  } catch (err) {
    return { ok: false, reason: `invalid config.json: ${(err as Error).message}` };
  }

  const parsed = caseConfigSchema.safeParse(rawConfig);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue && issue.path.length > 0 ? ` at "${issue.path.join('.')}"` : '';
    const msg = issue ? issue.message : parsed.error.message;
    return { ok: false, reason: `invalid config.json${where}: ${msg}` };
  }

  let workspacePath: string | undefined;
  if (parsed.data.workspace) {
    // Home-expanded; a relative path resolves against the case dir, like setup scripts.
    workspacePath = resolve(dir, expandHome(parsed.data.workspace.path));
    let isDir = false;
    try {
      isDir = statSync(workspacePath).isDirectory();
    } catch {
      isDir = false;
    }
    if (!isDir) {
      return { ok: false, reason: `workspace.path "${workspacePath}" is not an existing directory` };
    }
  } else if (!existsSync(join(dir, 'src.zip'))) {
    return { ok: false, reason: 'missing files: src.zip' };
  }

  return {
    ok: true,
    case: {
      name,
      ephemeral: false,
      dir,
      prompt: readFileSync(join(dir, 'prompt.md'), 'utf8'),
      qna: readFileSync(join(dir, 'qna.md'), 'utf8'),
      evaluation: readFileSync(join(dir, 'evaluation.md'), 'utf8'),
      ...(workspacePath !== undefined ? { workspacePath } : { srcZipPath: join(dir, 'src.zip') }),
      config: parsed.data,
    },
  };
}
