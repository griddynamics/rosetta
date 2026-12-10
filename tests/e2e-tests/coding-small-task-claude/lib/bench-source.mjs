// Paths into the published Saleor benchmark folder.
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

export const CASE_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
export const REPO = resolve(CASE_DIR, '../../..');
export const SB = join(REPO, 'rosetta-benchmarks', 'saleor');
export const PLUGIN_COMMIT = '6215332c67c8dfe95ec24ddf16279c249e664dcf';
export const PLUGIN_DIR = join(CASE_DIR, '..', '.runtime', 'saleor-rosetta-6215332c');
export const BENCHMARKS_MD = join(SB, '..', 'BENCHMARKS.md');
export const AUTO = join(SB, 'checks', 'auto');
export const EXECUTE = join(SB, 'checks', 'execute', 'small-task-execute.md');
