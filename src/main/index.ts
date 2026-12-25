import { TransfersManager } from './services/transfers-manager';
import { ShellsManager } from './services/shells-manager';
import { probeExecutable } from './services/database-tools';
import { DatabaseTools } from './services/database-tools';
import { DatabaseTransfersManager } from './services/database-transfers-manager';
import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  net,
  safeStorage,
  session,
  shell
} from 'electron';
import * as path from 'node:path';
import { getConnection, migrateConnectionSecrets } from './db/connections.repo';
import { configureSecretStorage } from './db/secret-codec';
import { closeDb, getDb } from './db/database';
import { getSettings } from './db/settings.repo';
import { registerAllIpc } from './ipc';
import { createUtilityDeps } from './services/fork';
import { SessionManager } from './services/sessions-manager';
import { TabManager } from './services/tabs-manager';
import { ToolPathApprovals } from './services/tool-path-approvals';
import { sweepStaleSecretDirs } from './services/secret-dir-sweep';
import { createApplicationMenu } from './menu';
import { createMainWindow } from './window';
import { installFileLogger, logsDirectory } from './logger';
import { UpdateService } from './services/updates';
import { checkForUpdatesInteractively } from './update-dialog';
import { IPC } from '../shared/ipc';

app.setName('DinoDB');

// One DinoDB at a time: a second copy would open the same local database and
// start its own background processes. A second launch focuses this window.
const isPrimaryInstance = app.requestSingleInstanceLock();
if (!isPrimaryInstance) app.exit(0);

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win === undefined) {
    if (app.isReady()) createMainWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

const logsDir = logsDirectory(app.getPath('userData'));
if (isPrimaryInstance) installFileLogger(logsDir);
console.info(
  `DinoDB ${app.getVersion()} starting (Electron ${process.versions.electron}, ${process.platform} ${process.arch})`
);

process.on('uncaughtException', (error) => {
  console.error('DinoDB: uncaught exception:', error);
});
process.on('unhandledRejection', (reason) => {
  console.error('DinoDB: unhandled promise rejection:', reason);
});
app.on('child-process-gone', (_event, details) => {
  if (details.reason !== 'clean-exit' && details.reason !== 'killed') {
    console.warn('DinoDB: child process gone:', details.type, details.reason, details.name ?? '');
  }
});

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-frame-navigate', (event) => event.preventDefault());
  contents.on('will-redirect', (event) => event.preventDefault());
});

// The UI only needs clipboard writes (copy cell, name, URL); deny camera,
// microphone, notifications, geolocation, etc.
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write']);

function restrictPermissions(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_contents, permission) =>
    ALLOWED_PERMISSIONS.has(permission)
  );
}

app.whenReady().then(() => {
  if (!isPrimaryInstance) return;
  restrictPermissions();
  configureSecretStorage(safeStorage);
  // Delete credential temp folders left behind by crashed DinoDB processes.
  void sweepStaleSecretDirs({
    tempRoot: app.getPath('temp'),
    jobsRoot: path.join(app.getPath('userData'), 'database-tool-jobs')
  }).catch(() => {});
  let db: ReturnType<typeof getDb>;
  try {
    db = getDb(path.join(app.getPath('userData'), 'dinodb.db'));
  } catch (error) {
    console.error('DinoDB: could not open the local database:', error);
    dialog.showErrorBox(
      'DinoDB could not start',
      `The local database with your connections and settings could not be opened or upgraded.\n\n${error instanceof Error ? error.message : String(error)}\n\nA backup made before any upgrade is kept next to it in:\n${app.getPath('userData')}\n\nLogs: ${logsDir}`
    );
    app.exit(1);
    return;
  }
  try {
    migrateConnectionSecrets(db);
  } catch (error) {
    console.warn('DinoDB: could not encrypt saved connection secrets', error);
  }
  const utilityDeps = createUtilityDeps();
  const sessions = new SessionManager(utilityDeps, (id) => getConnection(db, id));
  const tabs = new TabManager(utilityDeps);
  const transfers = new TransfersManager();
  const databaseTools = new DatabaseTools({
    platform: process.platform,
    env: process.env,
    probe: probeExecutable,
    bundledDir: path.join(
      app.isPackaged
        ? process.resourcesPath
        : path.join(
            app.getAppPath(),
            '.cache',
            'mongodb-tools',
            `${process.platform}-${process.arch}`
          ),
      'mongodb-tools',
      'bin'
    )
  });
  const shells = new ShellsManager(
    databaseTools,
    () => getSettings(db),
    (id) => getConnection(db, id)
  );
  const databaseTransfers = new DatabaseTransfersManager(
    databaseTools,
    () => getSettings(db),
    (id) => getConnection(db, id),
    (id, database) => transfers.hasActiveImport(id, database)
  );
  const updates = new UpdateService({
    currentVersion: app.getVersion(),
    fetch: (url, init) => net.fetch(url, init),
    isEnabled: () => app.isPackaged && getSettings(db).checkForUpdates,
    onUpdateAvailable: (update) => {
      console.info(`DinoDB: version ${update.version} is available`);
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(IPC.updateAvailable, update);
      }
    }
  });
  const toolPaths = new ToolPathApprovals();
  // Paths saved earlier were chosen by the user; keep accepting them.
  toolPaths.approveAll(getSettings(db));
  registerAllIpc({
    db: () => db,
    sessions,
    tabs,
    transfers,
    shells,
    databaseTools,
    databaseTransfers,
    toolPaths,
    utilityDeps,
    updates
  });
  const settings = getSettings(db);
  nativeTheme.themeSource = settings.theme;
  createMainWindow(settings.theme);
  createApplicationMenu({
    checkForUpdates: () => {
      void checkForUpdatesInteractively(updates).catch((error: unknown) =>
        console.error('DinoDB: update check failed:', error)
      );
    },
    showLogs: () => void shell.openPath(logsDir)
  });
  updates.start();
  let quitting = false;
  let shutdownReady = false;
  app.on('before-quit', (event) => {
    if (shutdownReady) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    void Promise.allSettled([databaseTransfers.disposeAll(), shells.disposeAll()]).finally(() => {
      shutdownReady = true;
      // With nothing to clean up this runs before Electron has finished
      // cancelling the first quit, which would then leave the app running
      // without a window. Wait for the next turn of the event loop.
      setImmediate(() => app.quit());
    });
  });

  app.on('will-quit', () => {
    updates.stop();
    transfers.disposeAll();
    tabs.disposeAll();
    sessions.disposeAll();
    closeDb();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
});
