import { BrowserWindow, shell } from 'electron';
import { handleIpc } from './guard';
import { IPC } from '../../shared/ipc';
import { RELEASES_URL, isReleasePageUrl } from '../services/updates';
import type { IpcDeps } from './index';
import { getSettings } from '../db/settings.repo';
import { createMainWindow } from '../window';

export function registerAppIpc(deps: IpcDeps): void {
  handleIpc(IPC.updatesGet, () => deps.updates.latest());

  // The renderer cannot pass a URL: main opens the page it found itself.
  handleIpc(IPC.updatesOpen, async () => {
    const url = deps.updates.latest()?.url ?? RELEASES_URL;
    if (isReleasePageUrl(url)) await shell.openExternal(url);
  });

  // Used by the renderer's error screen. A reload would keep the old tabs'
  // background processes; destroying the window releases them.
  handleIpc(IPC.appReopenWindow, (event) => {
    const old = BrowserWindow.fromWebContents(event.sender);
    createMainWindow(getSettings(deps.db()).theme);
    setImmediate(() => {
      if (old !== null && !old.isDestroyed()) old.destroy();
    });
  });
}
