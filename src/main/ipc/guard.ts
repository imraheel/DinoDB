import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Every IPC handler goes through `handleIpc`, which rejects calls that do not
 * come from DinoDB's own renderer page (for example a frame that somehow
 * navigated elsewhere). Navigation and new windows are already blocked in
 * main/index.ts; this is defence in depth.
 */

export interface TrustedRenderer {
  /** The Vite dev server URL in development (ELECTRON_RENDERER_URL). */
  devUrl?: string;
  /** The packaged renderer entry file (out/renderer/index.html). */
  indexFile: string;
}

export function isTrustedRendererUrl(url: string, trusted: TrustedRenderer): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (trusted.devUrl) {
    try {
      return parsed.origin === new URL(trusted.devUrl).origin;
    } catch {
      return false;
    }
  }
  if (parsed.protocol !== 'file:') return false;
  try {
    return path.resolve(fileURLToPath(parsed)) === path.resolve(trusted.indexFile);
  } catch {
    return false;
  }
}

function defaultTrustedRenderer(): TrustedRenderer {
  return {
    devUrl: process.env.ELECTRON_RENDERER_URL,
    // Same file window.ts loads with win.loadFile().
    indexFile: path.join(__dirname, '../renderer/index.html')
  };
}

export function assertTrustedSender(
  event: IpcMainInvokeEvent,
  trusted: TrustedRenderer = defaultTrustedRenderer()
): void {
  const url = event.senderFrame?.url;
  if (url === undefined || !isTrustedRendererUrl(url, trusted)) {
    throw new Error('Rejected IPC call from an untrusted sender.');
  }
}

/** `ipcMain.handle` that first verifies the sender is DinoDB's renderer. */
export function handleIpc<Args extends unknown[], Result>(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: Args) => Result
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event);
    return listener(event, ...(args as Args));
  });
}
