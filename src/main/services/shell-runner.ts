import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, chmod } from 'node:fs/promises';
import { shellTempPrefix } from './secret-dir-sweep';
import { join } from 'node:path';
import { buildMongoUri } from '../../shared/mongo-uri';
import type { ConnectionConfig } from '../../shared/types';
import type { ShellProgress } from '../../shared/shell';
import { terminateTool } from '../../shared/tool-process';
import { createToolOutputRedactor, redactToolOutput } from '../../utility/database-tool-command';
import { ToolLogDecoder } from '../../utility/database-tool-progress';

export interface ShellRun {
  tabId: string;
  executable: string;
  connection: ConnectionConfig;
  database: string;
  script: string;
  tempRoot: string;
  timeoutMs: number;
}

/** Console output kept for the renderer (UTF-16 code units). */
export const SHELL_OUTPUT_LIMIT = 64000;

/**
 * Bounded console tail. Appending is O(line length): chunks are only joined
 * and trimmed once they reach twice the limit, instead of slicing the whole
 * buffer for every line.
 */
export class OutputTail {
  private chunks: string[] = [];
  private length = 0;
  truncated = false;

  constructor(private readonly limit = SHELL_OUTPUT_LIMIT) {}

  append(text: string): void {
    this.chunks.push(text);
    this.length += text.length;
    if (this.length > this.limit * 2) this.compact();
  }

  private compact(): void {
    const joined = this.chunks.join('');
    const tail = joined.length > this.limit ? joined.slice(-this.limit) : joined;
    if (tail.length < joined.length) this.truncated = true;
    this.chunks = [tail];
    this.length = tail.length;
  }

  toString(): string {
    this.compact();
    return this.chunks[0] ?? '';
  }
}

/** Credentials stay in a private file, never in process arguments. */
export function shellBootstrap(uri: string, database: string, scriptPath: string): string {
  return `db = connect(${JSON.stringify(uri)});\ndb = db.getSiblingDB(${JSON.stringify(database)});\nload(${JSON.stringify(scriptPath)});\n`;
}

export async function runShell(
  job: ShellRun,
  signal: AbortSignal,
  send: (progress: ShellProgress) => void,
  spawnChild: typeof spawn = spawn
): Promise<void> {
  const start = Date.now();
  const progress: ShellProgress = {
    tabId: job.tabId,
    state: 'starting',
    output: '',
    truncated: false,
    elapsedMs: 0
  };
  let dir: string | undefined;
  let uri = '';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let force: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  // Output is kept as a bounded tail and only materialised when sent. Updates
  // go out when output changed (at most every 200ms) and otherwise once a
  // second so the elapsed time keeps ticking. No HTML/ANSI interpretation
  // happens in the renderer.
  const tail = new OutputTail();
  let outputDirty = false;
  let lastEmit = 0;
  const emit = () => {
    if (outputDirty) {
      progress.output = tail.toString();
      progress.truncated = tail.truncated;
      outputDirty = false;
    }
    lastEmit = Date.now();
    send({ ...progress, elapsedMs: lastEmit - start });
  };
  const heartbeat = setInterval(() => {
    if (outputDirty || Date.now() - lastEmit >= 1000) emit();
  }, 200);
  let redact = createToolOutputRedactor(job.connection, '');
  const append = (line: string) => {
    tail.append(`${redact(line)}\n`);
    outputDirty = true;
  };
  try {
    signal.throwIfAborted();
    uri = buildMongoUri(job.connection);
    redact = createToolOutputRedactor(job.connection, uri);
    dir = await mkdtemp(join(job.tempRoot, shellTempPrefix()));
    await chmod(dir, 0o700);
    const script = join(dir, 'script.js');
    const bootstrap = join(dir, 'bootstrap.js');
    await writeFile(script, job.script, { mode: 0o600, flag: 'wx' });
    await writeFile(bootstrap, shellBootstrap(uri, job.database, script), {
      mode: 0o600,
      flag: 'wx'
    });
    signal.throwIfAborted();
    const child = spawnChild(job.executable, ['--nodb', '--norc', '--quiet', '--file', bootstrap], {
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NO_COLOR: '1',
        TERM: 'dumb',
        // Turns mongosh telemetry off. Despite the name, mongosh's
        // `forceDisableTelemetry` getter honours this variable (verified in the
        // bundled mongosh 2.5.10; `DO_NOT_TRACK` is not read). Re-check when
        // upgrading mongosh. Calling disableTelemetry() instead would change
        // the user's global mongosh config.
        MONGOSH_FORCE_DISABLE_TELEMETRY_FOR_TESTING: '1'
      }
    });
    const stop = () => {
      progress.state = 'cancelling';
      emit();
      if (child.pid) void terminateTool(child.pid);
      if (!force)
        force = setTimeout(() => {
          if (child.pid) void terminateTool(child.pid, true);
        }, 4000);
    };
    const decoders = [new ToolLogDecoder(append), new ToolLogDecoder(append)];
    child.stdout.on('data', (data: Buffer) => decoders[0].write(data));
    child.stderr.on('data', (data: Buffer) => decoders[1].write(data));
    let spawnError: Error | undefined;
    const closed = new Promise<void>((resolve, reject) => {
      child.once('error', (error) => {
        spawnError = error;
      });
      child.once('close', (code, exitSignal) => {
        signal.removeEventListener('abort', stop);
        if (timeout) clearTimeout(timeout);
        if (force) clearTimeout(force);
        decoders.forEach((decoder) => decoder.finish());
        progress.exitCode = code ?? undefined;
        if (spawnError) reject(spawnError);
        else if (timedOut)
          reject(
            new Error(
              'Script exceeded the configured query timeout. Database writes already applied are not rolled back.'
            )
          );
        else if (signal.aborted)
          reject(new Error('Script stopped. Database writes already applied are not rolled back.'));
        else if (code !== 0 || exitSignal)
          reject(
            new Error(
              `Mongosh stopped (${exitSignal ?? `exit ${code}`}). Review the console output.`
            )
          );
        else resolve();
      });
    });
    signal.addEventListener('abort', stop, { once: true });
    progress.state = 'running';
    emit();
    timeout = setTimeout(() => {
      timedOut = true;
      stop();
    }, job.timeoutMs);
    if (signal.aborted) stop();
    await closed;
    progress.state = 'completed';
  } catch (error) {
    progress.state = signal.aborted ? 'cancelled' : 'failed';
    progress.error = redactToolOutput(
      error instanceof Error ? error.message : String(error),
      job.connection,
      uri
    );
  } finally {
    clearInterval(heartbeat);
    if (timeout) clearTimeout(timeout);
    if (force) clearTimeout(force);
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
    emit();
  }
}
