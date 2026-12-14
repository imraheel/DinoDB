import type { TransfersManager } from '../services/transfers-manager';
import type { ShellsManager } from '../services/shells-manager';
import { registerShellsIpc } from './shells.ipc';
import type { DatabaseTools } from '../services/database-tools';
import type { DatabaseTransfersManager } from '../services/database-transfers-manager';
import { registerDatabaseToolsIpc } from './database-tools.ipc';
import { registerDatabaseTransfersIpc } from './database-transfers.ipc';
import { registerTransfersIpc } from './transfers.ipc';
import type { DatabaseHandle } from '../db/database';
import type { UtilityClientDeps } from '../services/utility-client';
import type { SessionManager } from '../services/sessions-manager';
import type { TabManager } from '../services/tabs-manager';
import type { ToolPathApprovals } from '../services/tool-path-approvals';
import { registerConnectionsIpc } from './connections.ipc';
import { registerSessionsIpc } from './sessions.ipc';
import { registerSettingsIpc } from './settings.ipc';
import { registerTabsIpc } from './tabs.ipc';
import { registerAppIpc } from './app.ipc';
import type { UpdateService } from '../services/updates';

export interface IpcDeps {
  db: () => DatabaseHandle;
  sessions: SessionManager;
  tabs: TabManager;
  transfers: TransfersManager;
  shells: ShellsManager;
  databaseTools: DatabaseTools;
  databaseTransfers: DatabaseTransfersManager;
  toolPaths: ToolPathApprovals;
  utilityDeps: UtilityClientDeps;
  updates: UpdateService;
}

export function registerAllIpc(deps: IpcDeps): void {
  registerConnectionsIpc(deps);
  registerSessionsIpc(deps);
  registerTabsIpc(deps);
  registerTransfersIpc(deps);
  registerShellsIpc(deps);
  registerDatabaseToolsIpc(deps);
  registerDatabaseTransfersIpc(deps);
  registerSettingsIpc(deps);
  registerAppIpc(deps);
}
