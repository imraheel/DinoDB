import { handleIpc } from './guard';
import { IPC } from '../../shared/ipc';
import type { IpcDeps } from './index';
export function registerShellsIpc(deps: IpcDeps): void {
  handleIpc(IPC.shellStart, (event, input: { tabId: string; script: string }) =>
    deps.shells.start(input.tabId, event.sender, input.script)
  );
  handleIpc(IPC.shellCancel, (event, id: string) => deps.shells.cancel(id, event.sender));
  handleIpc(IPC.shellSnapshot, (event, id: string) => deps.shells.snapshot(id, event.sender));
}
