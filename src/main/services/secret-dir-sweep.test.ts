import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isProcessAlive,
  jobDirName,
  shellTempPrefix,
  sweepStaleSecretDirs
} from './secret-dir-sweep';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dinodb-sweep-test-'));
  roots.push(dir);
  return dir;
}

async function makeDir(root: string, name: string): Promise<void> {
  await mkdir(join(root, name));
  await writeFile(join(root, name, 'secret'), 'mongodb://user:pass@host');
}

describe('sweepStaleSecretDirs', () => {
  it('removes folders of dead processes and legacy folders, keeping live ones', async () => {
    const tempRoot = await makeRoot();
    const jobsRoot = await makeRoot();
    await makeDir(tempRoot, `${shellTempPrefix(111)}abc`);
    await makeDir(tempRoot, `${shellTempPrefix(222)}def`);
    await makeDir(tempRoot, 'dinodb-shell-legacyXYZ');
    await makeDir(tempRoot, 'unrelated-folder');
    await makeDir(jobsRoot, jobDirName('run-a', 111));
    await makeDir(jobsRoot, jobDirName('run-b', 222));
    await makeDir(jobsRoot, 'legacy-run');

    const alive = new Set([222]);
    const removed = await sweepStaleSecretDirs({
      tempRoot,
      jobsRoot,
      isAlive: (pid) => alive.has(pid)
    });

    expect((await readdir(tempRoot)).sort()).toEqual(
      [`${shellTempPrefix(222)}def`, 'unrelated-folder'].sort()
    );
    expect(await readdir(jobsRoot)).toEqual([jobDirName('run-b', 222)]);
    expect(removed).toHaveLength(4);
  });

  it('does nothing when the folders do not exist', async () => {
    const root = await makeRoot();
    expect(
      await sweepStaleSecretDirs({ tempRoot: join(root, 'missing'), jobsRoot: join(root, 'none') })
    ).toEqual([]);
  });
});

describe('isProcessAlive', () => {
  it('detects the current process and a missing one', () => {
    expect(isProcessAlive(process.pid)).toBe(true);
    expect(isProcessAlive(2 ** 22 + 12345)).toBe(false);
  });
});
