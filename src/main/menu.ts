import {
  Menu,
  app,
  BrowserWindow,
  type BaseWindow,
  type MenuItemConstructorOptions,
  shell
} from 'electron';
import { IPC, type MenuAction } from '../shared/ipc';
import { openAboutWindow } from './about';
import { ISSUES_URL, RELEASES_URL } from './services/updates';

export interface MenuDeps {
  /** Help → Check for Updates…: checks now and reports the result in a dialog. */
  checkForUpdates(): void;
  /** Help → Show Logs: opens the folder holding main.log. */
  showLogs(): void;
}

function openUrl(url: string): void {
  void shell.openExternal(url);
}

function sendMenuAction(win: BaseWindow | undefined, action: MenuAction): void {
  if (win instanceof BrowserWindow && !win.isDestroyed()) {
    win.webContents.send(IPC.menuAction, action);
  }
}

export function createApplicationMenu(deps: MenuDeps): void {
  const isMac = process.platform === 'darwin';
  const preferences: MenuItemConstructorOptions = {
    label: isMac ? 'Settings…' : 'Preferences…',
    accelerator: 'CmdOrCtrl+,',
    click: (_menuItem, browserWindow) => sendMenuAction(browserWindow, 'open-preferences')
  };
  const checkForUpdates: MenuItemConstructorOptions = {
    label: 'Check for Updates…',
    click: () => deps.checkForUpdates()
  };

  const macAppMenu: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        {
          label: 'About DinoDB',
          click: () => openAboutWindow()
        },
        checkForUpdates,
        { type: 'separator' },
        preferences,
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }
  ];

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? macAppMenu : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Connection',
          accelerator: 'CmdOrCtrl+N',
          click: (_menuItem, browserWindow) => sendMenuAction(browserWindow, 'new-connection')
        },
        {
          label: 'Connect',
          accelerator: 'CmdOrCtrl+O',
          click: (_menuItem, browserWindow) => sendMenuAction(browserWindow, 'open-connections')
        },
        ...(isMac ? [] : [preferences]),
        { type: 'separator' },
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: (_menuItem, browserWindow) => sendMenuAction(browserWindow, 'close-tab')
        },
        { role: 'close', accelerator: 'CmdOrCtrl+Shift+W' },
        ...(isMac
          ? []
          : ([
              { type: 'separator' },
              { role: 'quit', accelerator: 'Ctrl+Q' }
            ] as MenuItemConstructorOptions[]))
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        // Developer tools are for development builds only.
        ...(app.isPackaged
          ? []
          : ([{ role: 'toggleDevTools' }, { type: 'separator' }] as MenuItemConstructorOptions[])),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        // "CmdOrCtrl+Plus" needs Shift on most layouts; also accept the unshifted "=" key.
        { role: 'zoomIn', accelerator: 'CmdOrCtrl+=', visible: false },
        { role: 'zoomOut' }
      ]
    },
    {
      // Explicit submenu: the default Windows "Window" menu binds Ctrl+W to closing the
      // window, which would shadow "Close Tab".
      label: 'Window',
      submenu: isMac
        ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
        : [{ role: 'minimize' }]
    },
    {
      role: 'help',
      submenu: [
        {
          label: 'Release Notes',
          click: () => openUrl(`${RELEASES_URL}/tag/v${app.getVersion()}`)
        },
        { label: 'Report an Issue…', click: () => openUrl(`${ISSUES_URL}/new`) },
        { label: 'Show Logs', click: () => deps.showLogs() },
        ...(isMac
          ? []
          : ([
              { type: 'separator' },
              checkForUpdates,
              { label: 'About DinoDB', click: () => openAboutWindow() }
            ] as MenuItemConstructorOptions[]))
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
