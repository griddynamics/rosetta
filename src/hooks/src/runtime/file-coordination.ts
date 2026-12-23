import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { debugLogBranch } from './debug-log';

export interface TimedLockOptions {
  staleAfterMs: number;
}

export const ensureDirectory = (dir: string): void => {
  fs.mkdirSync(dir, { recursive: true });
  debugLogBranch('file-coordination', 'ensure-directory', { dir });
};

export const hashKey = (key: string, size = 24): string => {
  const hash = createHash('sha256').update(key).digest('hex').slice(0, size);
  debugLogBranch('file-coordination', 'hash-key', {
    key,
    size,
    hash,
  });
  return hash;
};

export const hashedFilePath = (
  dir: string,
  key: string,
  ext: string,
  size = 24,
): string => {
  const hashedPath = path.join(dir, `${hashKey(key, size)}${ext}`);
  debugLogBranch('file-coordination', 'hashed-file-path', {
    dir,
    key,
    ext,
    size,
    hashedPath,
  });
  return hashedPath;
};

// The helper writes Date.now(): 13 digits until the year 2286. Anything else,
// such as a partly written value, is not a timestamp.
const TIMESTAMP_RE = /^\d{13}$/;

export const readTimestampFile = (filePath: string): number | null => {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8').trim();
    const parsed = TIMESTAMP_RE.test(raw) ? Number(raw) : null;
    debugLogBranch('file-coordination', 'read-timestamp', {
      filePath,
      raw,
      parsed,
      valid: parsed !== null,
    });
    return parsed;
  } catch {
    debugLogBranch('file-coordination', 'read-timestamp-miss', { filePath });
    return null;
  }
};

// A lock is dated by its content, else by its modification time (its creator may
// have been killed, or failed, before writing). Null when the file is missing.
const readLockDate = (lockPath: string): number | null => {
  const written = readTimestampFile(lockPath);
  if (written !== null) return written;
  try {
    return fs.statSync(lockPath).mtimeMs;
  } catch {
    return null;
  }
};

// Stale in either direction: a date far in the future is as unusable as an old one.
const isStaleLock = (
  lockPath: string,
  opts: TimedLockOptions,
  now: number,
): boolean => {
  const lockedAt = readLockDate(lockPath);
  const stale = lockedAt !== null && Math.abs(now - lockedAt) > opts.staleAfterMs;
  debugLogBranch('file-coordination', 'lock-existing-state', {
    lockPath,
    lockedAt,
    now,
    ageMs: lockedAt === null ? null : now - lockedAt,
    staleAfterMs: opts.staleAfterMs,
    stale,
  });
  return stale;
};

// Exclusive create. Once the file exists the caller owns the lock, even if the
// timestamp cannot be written: the lock is then dated by its modification time.
const createLock = (lockPath: string, now: number): boolean => {
  let fd: number;
  try {
    fd = fs.openSync(lockPath, 'wx');
  } catch {
    debugLogBranch('file-coordination', 'lock-create-collision', { lockPath, now });
    return false;
  }
  try {
    fs.writeSync(fd, String(now));
  } catch {
    debugLogBranch('file-coordination', 'lock-write-failed', { lockPath, now });
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      debugLogBranch('file-coordination', 'lock-close-failed', { lockPath, now });
    }
  }
  debugLogBranch('file-coordination', 'lock-created', { lockPath, now });
  return true;
};

// Removing a stale lock takes a second lock, `<lock>.reclaim`, and a second look:
// otherwise a caller could unlink the lock another one has just created. The
// second look reads the clock again, because after a long pause the caller's
// `now` would make a live lock look far in the future. The guard is a timed lock
// itself, so one left by a dead process is recovered the same way.
const reclaimStaleLock = (
  lockPath: string,
  opts: TimedLockOptions,
  now: number,
): boolean => {
  const guardPath = `${lockPath}.reclaim`;
  if (!tryAcquireTimedLock(guardPath, opts)) {
    debugLogBranch('file-coordination', 'lock-reclaim-busy', { lockPath, guardPath });
    return false;
  }
  try {
    const checkedAt = Math.max(now, Date.now());
    if (!isStaleLock(lockPath, opts, checkedAt)) {
      debugLogBranch('file-coordination', 'lock-recheck-not-stale', { lockPath, checkedAt });
      return false;
    }
    try {
      fs.unlinkSync(lockPath);
      debugLogBranch('file-coordination', 'lock-stale-removed', { lockPath, checkedAt });
    } catch {
      debugLogBranch('file-coordination', 'lock-stale-remove-failed', { lockPath, checkedAt });
      return false;
    }
    return createLock(lockPath, checkedAt);
  } finally {
    releaseLockFile(guardPath);
  }
};

export const tryAcquireTimedLock = (
  lockPath: string,
  opts: TimedLockOptions,
  now = Date.now(),
): boolean => {
  debugLogBranch('file-coordination', 'lock-acquire-start', {
    lockPath,
    staleAfterMs: opts.staleAfterMs,
    now,
  });

  if (createLock(lockPath, now)) {
    debugLogBranch('file-coordination', 'lock-acquire-result', {
      lockPath,
      acquired: true,
      reason: 'created',
    });
    return true;
  }

  if (isStaleLock(lockPath, opts, now)) {
    const reacquired = reclaimStaleLock(lockPath, opts, now);
    debugLogBranch('file-coordination', 'lock-acquire-result', {
      lockPath,
      acquired: reacquired,
      reason: 'stale-retry',
    });
    return reacquired;
  }

  debugLogBranch('file-coordination', 'lock-busy', {
    lockPath,
    now,
    staleAfterMs: opts.staleAfterMs,
  });
  debugLogBranch('file-coordination', 'lock-acquire-result', {
    lockPath,
    acquired: false,
    reason: 'busy',
  });
  return false;
};

export const releaseLockFile = (lockPath: string): void => {
  debugLogBranch('file-coordination', 'lock-release-start', { lockPath });
  try {
    fs.unlinkSync(lockPath);
    debugLogBranch('file-coordination', 'lock-released', { lockPath });
  } catch {
    debugLogBranch('file-coordination', 'lock-release-miss', { lockPath });
  }
};
