import { nativeTheme } from 'electron';
import { handleIpc } from './guard';
import { IPC } from '../../shared/ipc';
import type { AppSettings } from '../../shared/types';
import { getSettings, saveSettings } from '../db/settings.repo';
import type { IpcDeps } from './index';

export function registerSettingsIpc(deps: IpcDeps): void {
  handleIpc(IPC.settingsGet, () => getSettings(deps.db()));

  handleIpc(IPC.settingsSave, (_event, patch: Partial<AppSettings>) => {
    // Tool paths are executables the main process will run: only accept paths
    // the user picked in the native file dialog (or that were already saved).
    deps.toolPaths.assertApproved(patch);
    const saved = saveSettings(deps.db(), patch);
    nativeTheme.themeSource = saved.theme;
    return saved;
  });
}
