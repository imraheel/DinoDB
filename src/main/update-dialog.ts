import { BrowserWindow, dialog, shell } from 'electron';
import { RELEASES_URL, isReleasePageUrl, type UpdateService } from './services/updates';

function openReleasePage(url: string): void {
  if (isReleasePageUrl(url)) void shell.openExternal(url);
}

/** Help → Check for Updates…: checks now and always reports the outcome. */
export async function checkForUpdatesInteractively(updates: UpdateService): Promise<void> {
  const result = await updates.check();
  const parent = BrowserWindow.getFocusedWindow() ?? undefined;
  const show = (options: Electron.MessageBoxOptions) =>
    parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);

  if (result.status === 'available') {
    const { update } = result;
    const { response } = await show({
      type: 'info',
      message: `DinoDB ${update.version} is available`,
      detail: `You have version ${update.currentVersion}. Download the new version from GitHub and install it over this one; your connections and settings are kept.`,
      buttons: ['Download', 'Later'],
      defaultId: 0,
      cancelId: 1
    });
    if (response === 0) openReleasePage(update.url);
  } else if (result.status === 'current') {
    await show({
      type: 'info',
      message: 'DinoDB is up to date',
      detail: `Version ${result.latestVersion} is the latest version.`,
      buttons: ['OK']
    });
  } else {
    const { response } = await show({
      type: 'warning',
      message: 'Could not check for updates',
      detail: `${result.error}\n\nYou can see the latest version on GitHub Releases.`,
      buttons: ['Open GitHub Releases', 'OK'],
      defaultId: 1,
      cancelId: 1
    });
    if (response === 0) openReleasePage(RELEASES_URL);
  }
}
