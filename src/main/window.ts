import { app, BrowserWindow, dialog, nativeTheme } from 'electron';
import * as path from 'node:path';
import type { AppSettings } from '../shared/types';

function windowIconPath(): string | undefined {
  if (process.platform === 'darwin') {
    return undefined;
  }
  const iconFile = process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png';
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app.asar.unpacked', iconFile);
  }
  return path.join(app.getAppPath(), iconFile);
}

function backgroundColorFor(theme: AppSettings['theme']): string {
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
  return dark ? '#1E1E1E' : '#FFFFFF';
}

export function createMainWindow(theme: AppSettings['theme'] = 'system'): BrowserWindow {
  const options: Electron.BrowserWindowConstructorOptions = {
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: backgroundColorFor(theme),
    icon: windowIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  };

  if (process.platform === 'darwin') {
    options.titleBarStyle = 'hiddenInset';
    options.trafficLightPosition = { x: 12, y: 12 };
  }

  const win = new BrowserWindow(options);

  win.once('ready-to-show', () => win.show());

  // Without this a crashed renderer leaves a blank window with no way back.
  win.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error('DinoDB: window renderer process gone:', details.reason, details.exitCode);
    if (win.isDestroyed()) return;
    void dialog
      .showMessageBox(win, {
        type: 'error',
        message: 'DinoDB stopped responding',
        detail: `The window closed unexpectedly (${details.reason}). Reopen it to keep working; open tabs will be closed.`,
        buttons: ['Reopen Window', 'Quit'],
        defaultId: 0,
        cancelId: 1
      })
      .then(({ response }) => {
        if (response !== 0) {
          app.quit();
          return;
        }
        // A new window rather than a reload: destroying the old one releases
        // the background processes of its tabs (see the 'destroyed' hooks).
        createMainWindow(theme);
        if (!win.isDestroyed()) win.destroy();
      });
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}
