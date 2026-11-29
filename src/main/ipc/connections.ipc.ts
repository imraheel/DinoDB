import { handleIpc } from './guard';
import { IPC } from '../../shared/ipc';
import type { ConnectionInput } from '../../shared/types';
import { validateConnection } from '../../shared/validate';
import {
  deleteConnection,
  listConnections,
  resolveConnectionInput,
  saveConnection,
  toPublicConnection
} from '../db/connections.repo';
import { testConnection } from '../services/test-connection';
import type { IpcDeps } from './index';

export function registerConnectionsIpc(deps: IpcDeps): void {
  // Saved passwords never leave the main process; see toPublicConnection.
  handleIpc(IPC.connectionsList, () => listConnections(deps.db()).map(toPublicConnection));

  handleIpc(IPC.connectionsSave, (_event, input: ConnectionInput) => {
    const errors = validateConnection(input);
    if (errors.length > 0) throw new Error(errors.join('; '));
    return toPublicConnection(saveConnection(deps.db(), input));
  });

  handleIpc(IPC.connectionsDelete, (_event, id: string) => {
    deleteConnection(deps.db(), id);
    deps.shells.closeForConnection(id);
    deps.transfers.closeForConnection(id);
    deps.databaseTransfers.closeForConnection(id);
    deps.sessions.disconnect(id);
    deps.tabs.closeForConnection(id);
  });

  handleIpc(IPC.connectionsTest, (_event, input: ConnectionInput) =>
    testConnection(resolveConnectionInput(deps.db(), input), deps.utilityDeps)
  );
}
