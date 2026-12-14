import type { TransferProgress } from '../shared/transfer';
import type { ShellProgress } from '../shared/shell';
import type { DatabaseTransferProgress } from '../shared/database-transfer';
import type { UpdateInfo } from '../shared/updates';
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';
import type { MenuAction, MongoExplorerApi, UtilityRequest } from '../shared/ipc';

/**
 * One ipcRenderer listener per progress channel, shared by every tab that
 * subscribes. Each shell/transfer tab used to add its own listener, so more
 * than 10 open tabs triggered MaxListenersExceededWarning. Subscribers still
 * filter by tabId.
 */
function channel<T>(name: string): (callback: (value: T) => void) => () => void {
  const subscribers = new Set<(value: T) => void>();
  let attached = false;
  return (callback) => {
    subscribers.add(callback);
    if (!attached) {
      attached = true;
      ipcRenderer.on(name, (_event, value: T) => {
        for (const subscriber of subscribers) subscriber(value);
      });
    }
    return () => {
      subscribers.delete(callback);
    };
  };
}

const shellProgress = channel<ShellProgress>(IPC.shellProgress);
const databaseTransferProgress = channel<DatabaseTransferProgress>(IPC.databaseTransferProgress);
const transferProgress = channel<TransferProgress>(IPC.transferProgress);
const menuActions = channel<MenuAction>(IPC.menuAction);
const updateAvailable = channel<UpdateInfo>(IPC.updateAvailable);

const api: MongoExplorerApi = {
  startShell: (tabId, script) => ipcRenderer.invoke(IPC.shellStart, { tabId, script }),
  cancelShell: (id) => ipcRenderer.invoke(IPC.shellCancel, id),
  shellSnapshot: (id) => ipcRenderer.invoke(IPC.shellSnapshot, id),
  onShellProgress: shellProgress,
  browseDatabaseTool: (name) => ipcRenderer.invoke(IPC.databaseToolsBrowse, name),
  testDatabaseTools: (paths) => ipcRenderer.invoke(IPC.databaseToolsTest, paths),
  detectDatabaseTools: () => ipcRenderer.invoke(IPC.databaseToolsDetect),
  createDatabaseTransfer: (input) => ipcRenderer.invoke(IPC.databaseTransferCreate, input),
  chooseDatabaseTransferPath: (tabId, inputKind, gzip) =>
    ipcRenderer.invoke(IPC.databaseTransferChoose, { tabId, inputKind, gzip }),
  startDatabaseTransfer: (tabId, options) =>
    ipcRenderer.invoke(IPC.databaseTransferStart, { tabId, options }),
  databaseTransferSnapshot: (id) => ipcRenderer.invoke(IPC.databaseTransferSnapshot, id),
  cancelDatabaseTransfer: (id) => ipcRenderer.invoke(IPC.databaseTransferCancel, id),
  onDatabaseTransferProgress: databaseTransferProgress,
  listConnections: () => ipcRenderer.invoke(IPC.connectionsList),
  saveConnection: (input) => ipcRenderer.invoke(IPC.connectionsSave, input),
  deleteConnection: (id) => ipcRenderer.invoke(IPC.connectionsDelete, id),
  testConnection: (input) => ipcRenderer.invoke(IPC.connectionsTest, input),
  connectSession: (id) => ipcRenderer.invoke(IPC.sessionsConnect, id),
  listCollections: (connectionId, database) =>
    ipcRenderer.invoke(IPC.sessionsCollections, { connectionId, database }),
  disconnectSession: (id) => ipcRenderer.invoke(IPC.sessionsDisconnect, id),
  adminSession: ((connectionId: string, request: UtilityRequest) =>
    ipcRenderer.invoke(IPC.sessionsAdmin, {
      connectionId,
      request
    })) as MongoExplorerApi['adminSession'],
  createTab: (input) => ipcRenderer.invoke(IPC.tabsCreate, input),
  executeTab: ((tabId: string, request: UtilityRequest) =>
    ipcRenderer.invoke(IPC.tabsExecute, { tabId, request })) as MongoExplorerApi['executeTab'],
  closeTab: (id) => ipcRenderer.invoke(IPC.tabsClose, id),
  chooseTransferFile: (tabId, format) =>
    ipcRenderer.invoke(IPC.transferChooseFile, { tabId, format }),
  startTransfer: (tabId, format) => ipcRenderer.invoke(IPC.transferStart, { tabId, format }),
  cancelTransfer: (tabId) => ipcRenderer.invoke(IPC.transferCancel, tabId),
  transferSnapshot: (tabId) => ipcRenderer.invoke(IPC.transferSnapshot, tabId),
  onTransferProgress: transferProgress,
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  saveSettings: (patch) => ipcRenderer.invoke(IPC.settingsSave, patch),
  onMenuAction: menuActions,
  getAvailableUpdate: () => ipcRenderer.invoke(IPC.updatesGet),
  openUpdatePage: () => ipcRenderer.invoke(IPC.updatesOpen),
  onUpdateAvailable: updateAvailable,
  reopenWindow: () => ipcRenderer.invoke(IPC.appReopenWindow)
};

contextBridge.exposeInMainWorld('api', api);
contextBridge.exposeInMainWorld('versions', {
  node: process.versions.node,
  chrome: process.versions.chrome,
  electron: process.versions.electron
});
