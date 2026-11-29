import { TransfersManager } from './services/transfers-manager';
import { ShellsManager } from './services/shells-manager';
import { probeExecutable } from './services/database-tools';
import { DatabaseTools } from './services/database-tools';
import { DatabaseTransfersManager } from './services/database-transfers-manager';
import { app, BrowserWindow, nativeTheme, safeStorage, session } from 'electron';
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

app.setName('DinoDB');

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
  restrictPermissions();
  configureSecretStorage(safeStorage);
  // Delete credential temp folders left behind by crashed DinoDB processes.
  void sweepStaleSecretDirs({
    tempRoot: app.getPath('temp'),
    jobsRoot: path.join(app.getPath('userData'), 'database-tool-jobs')
  }).catch(() => {});
  const db = getDb(path.join(app.getPath('userData'), 'dinodb.db'));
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
    utilityDeps
  });
  const settings = getSettings(db);
  nativeTheme.themeSource = settings.theme;
  createMainWindow(settings.theme);
  createApplicationMenu();
  let quitting = false;
  let shutdownReady = false;
  app.on('before-quit', (event) => {
    if (shutdownReady) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    void Promise.allSettled([databaseTransfers.disposeAll(), shells.disposeAll()]).finally(() => {
      shutdownReady = true;
      app.quit();
    });
  });

  app.on('will-quit', () => {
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
