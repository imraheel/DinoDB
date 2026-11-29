import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

/*
 * Temporary folders that hold connection credentials (the mongosh bootstrap
 * script and the mongodump/mongorestore config file) are deleted when a job
 * finishes. After a crash or SIGKILL they would stay behind, so they are named
 * after the owning process and swept at startup.
 *
 * Several DinoDB instances can run at once, so a folder is only removed when
 * the process that created it is gone (or the folder predates PID naming).
 */

export const SHELL_TEMP_PREFIX = 'dinodb-shell-';

/** Prefix for a mongosh temp folder created by this process. */
export function shellTempPrefix(pid = process.pid): string {
  return `${SHELL_TEMP_PREFIX}${pid}-`;
}

/** Folder name for a database tool job created by this process. */
export function jobDirName(runId: string, pid = process.pid): string {
  return `${pid}-${runId}`;
}

export function isProcessAlive(pid: number): boolean {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to another user.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function ownerPid(name: string): number | null {
  const match = /^(\d+)-/.exec(name);
  if (match === null) return null;
  const pid = Number(match[1]);
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
}

async function sweep(
  root: string,
  pick: (name: string) => string | null,
  isAlive: (pid: number) => boolean
): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(root);
  } catch {
    return [];
  }
  const removed: string[] = [];
  for (const name of names) {
    const rest = pick(name);
    if (rest === null) continue;
    const pid = ownerPid(rest);
    if (pid !== null && isAlive(pid)) continue;
    try {
      await rm(join(root, name), { recursive: true, force: true });
      removed.push(name);
    } catch {
      // Best effort: try again on the next launch.
    }
  }
  return removed;
}

/**
 * Removes credential folders left by crashed DinoDB processes:
 * `<tempRoot>/dinodb-shell-<pid>-*` and `<jobsRoot>/<pid>-<runId>`.
 */
export async function sweepStaleSecretDirs(options: {
  tempRoot: string;
  jobsRoot: string;
  isAlive?: (pid: number) => boolean;
}): Promise<string[]> {
  const isAlive = options.isAlive ?? isProcessAlive;
  const shells = await sweep(
    options.tempRoot,
    (name) => (name.startsWith(SHELL_TEMP_PREFIX) ? name.slice(SHELL_TEMP_PREFIX.length) : null),
    isAlive
  );
  const jobs = await sweep(options.jobsRoot, (name) => name, isAlive);
  return [...shells, ...jobs];
}
