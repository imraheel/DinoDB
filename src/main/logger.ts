import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { format } from 'node:util';

/*
 * A small file logger for the main process. console.log/info/warn/error keep
 * printing to the terminal and are also appended to <logs>/main.log, so users
 * can attach the file to a bug report (Help → Show Logs). When the file grows
 * past MAX_BYTES it is renamed to main.old.log and a new one is started.
 */

const MAX_BYTES = 2 * 1024 * 1024;

type Level = 'info' | 'warn' | 'error';

let logFile: string | null = null;

/**
 * Removes credentials from text before it is written: the user:password part
 * of MongoDB URIs and `password` values in JSON-ish text.
 */
export function redact(text: string): string {
  return text
    .replace(/(mongodb(?:\+srv)?:\/\/)[^@/\s]*@/gi, '$1***@')
    .replace(/("?password"?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,}]+)/gi, '$1***');
}

export function formatLine(level: Level, args: unknown[], now: Date = new Date()): string {
  return `[${now.toISOString()}] [${level}] ${redact(format(...args))}\n`;
}

function write(level: Level, args: unknown[]): void {
  if (logFile === null) return;
  try {
    try {
      if (statSync(logFile).size > MAX_BYTES) {
        renameSync(logFile, path.join(path.dirname(logFile), 'main.old.log'));
      }
    } catch {
      // No log file yet.
    }
    appendFileSync(logFile, formatLine(level, args), { mode: 0o600 });
  } catch {
    // Logging must never break the app.
  }
}

export function logsDirectory(userData: string): string {
  return path.join(userData, 'logs');
}

/** Starts writing console output to `<dir>/main.log`. Returns the file path. */
export function installFileLogger(dir: string): string {
  mkdirSync(dir, { recursive: true });
  logFile = path.join(dir, 'main.log');
  const levels: [keyof Console & ('log' | 'info' | 'warn' | 'error'), Level][] = [
    ['log', 'info'],
    ['info', 'info'],
    ['warn', 'warn'],
    ['error', 'error']
  ];
  for (const [method, level] of levels) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      original(...args);
      write(level, args);
    };
  }
  return logFile;
}
