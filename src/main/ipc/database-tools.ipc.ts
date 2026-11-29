import { dialog } from 'electron';
import { handleIpc } from './guard';
import { IPC } from '../../shared/ipc';
import { toolName, type DatabaseToolsPaths } from '../../shared/database-tools';
import { getSettings } from '../db/settings.repo';
import type { IpcDeps } from './index';
export function registerDatabaseToolsIpc(deps: IpcDeps): void {
  handleIpc(IPC.databaseToolsBrowse, async (_event, name: unknown) => {
    const tool = toolName(name);
    const result = await dialog.showOpenDialog({
      title: `Choose ${tool} executable`,
      properties: ['openFile'],
      ...(process.platform === 'win32'
        ? { filters: [{ name: 'Executable', extensions: ['exe'] }] }
        : {})
    });
    const selected = result.canceled ? null : (result.filePaths[0] ?? null);
    if (selected !== null) deps.toolPaths.approve(selected);
    return selected;
  });
  handleIpc(IPC.databaseToolsTest, (_event, paths: DatabaseToolsPaths) => {
    if (
      !paths ||
      typeof paths.mongodumpPath !== 'string' ||
      typeof paths.mongorestorePath !== 'string' ||
      typeof paths.mongoshPath !== 'string'
    )
      throw new Error('Invalid tool paths.');
    deps.toolPaths.assertApproved(paths);
    return deps.databaseTools.test(paths);
  });
  handleIpc(IPC.databaseToolsDetect, () => deps.databaseTools.test(getSettings(deps.db())));
}
