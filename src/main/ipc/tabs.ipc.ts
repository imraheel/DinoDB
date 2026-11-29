import { handleIpc } from './guard';
import { IPC } from '../../shared/ipc';
import type { CreateTabInput, UtilityRequest } from '../../shared/ipc';
import { SCHEMA_SAMPLE_SIZE } from '../../shared/types';
import { getConnection } from '../db/connections.repo';
import { getSettings } from '../db/settings.repo';
import type { IpcDeps } from './index';

export function registerTabsIpc(deps: IpcDeps): void {
  handleIpc(IPC.tabsCreate, (event, input: CreateTabInput) => {
    const connection = getConnection(deps.db(), input.connectionId);
    if (connection === null) throw new Error(`Connection not found: ${input.connectionId}`);
    if (input.kind === 'shell')
      return { tabId: deps.shells.create(input, event.sender), fields: [] };
    if (input.kind === 'import' || input.kind === 'export') {
      const tabId = deps.transfers.create({ ...input, direction: input.kind }, event.sender);
      return { tabId, fields: [] };
    }
    return deps.tabs.create(input, connection, SCHEMA_SAMPLE_SIZE, event.sender);
  });

  handleIpc(IPC.tabsExecute, (event, payload: { tabId: string; request: UtilityRequest }) => {
    const settings = getSettings(deps.db());
    return deps.tabs.execute(payload.tabId, payload.request, settings.maxTimeMs, event.sender);
  });

  handleIpc(IPC.tabsClose, (event, tabId: string) => {
    if (deps.shells.owns(tabId, event.sender)) deps.shells.close(tabId);
    else if (deps.databaseTransfers.owns(tabId, event.sender)) deps.databaseTransfers.close(tabId);
    else if (deps.transfers.owns(tabId, event.sender)) deps.transfers.close(tabId);
    else if (deps.tabs.owns(tabId, event.sender)) deps.tabs.close(tabId);
    return null;
  });
}
