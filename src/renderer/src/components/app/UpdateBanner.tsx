import { useEffect, useState } from 'react';
import type { UpdateInfo } from '../../../../shared/updates';
import Banner from '../ui/Banner';

/** Shows "DinoDB X is available" when the main process finds a newer release. */
export default function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // The check may have finished before this window subscribed.
    void window.api
      .getAvailableUpdate()
      .then((found) => {
        if (active && found !== null) setUpdate(found);
      })
      .catch(() => {});
    const unsubscribe = window.api.onUpdateAvailable(setUpdate);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (update === null || dismissed === update.version) return null;

  return (
    <Banner
      tone="info"
      className="border-b border-border"
      onDismiss={() => setDismissed(update.version)}
    >
      DinoDB {update.version} is available (you have {update.currentVersion}).{' '}
      <button
        type="button"
        className="font-medium text-accent hover:underline"
        onClick={() => void window.api.openUpdatePage().catch(() => {})}
      >
        Download from GitHub
      </button>
    </Banner>
  );
}
