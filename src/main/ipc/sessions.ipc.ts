import { handleIpc } from './guard';
import { IPC, type AdminUtilityRequest } from '../../shared/ipc';
import { touchLastConnected } from '../db/connections.repo';
import type { IpcDeps } from './index';

export function registerSessionsIpc(deps: IpcDeps): void {
  handleIpc(IPC.sessionsConnect, (_event, connectionId: string) =>
    deps.sessions.connect(connectionId).then((result) => {
      touchLastConnected(deps.db(), connectionId);
      return result;
    })
  );

  handleIpc(
    IPC.sessionsCollections,
    (_event, payload: { connectionId: string; database: string }) =>
      deps.sessions
        .listCollections(payload.connectionId, payload.database)
        .then((collections) => ({ collections }))
  );

  handleIpc(
    IPC.sessionsAdmin,
    (_event, payload: { connectionId: string; request: AdminUtilityRequest }) =>
      deps.sessions.admin(payload.connectionId, payload.request)
  );

  handleIpc(IPC.sessionsDisconnect, (_event, connectionId: string) => {
    deps.transfers.closeForConnection(connectionId);
    deps.shells.closeForConnection(connectionId);
    deps.databaseTransfers.closeForConnection(connectionId);
    deps.sessions.disconnect(connectionId);
    return null;
  });
}
