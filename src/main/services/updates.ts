import { compareVersions } from '../../shared/version';
import type { UpdateCheckResult, UpdateInfo } from '../../shared/updates';

/*
 * Release builds are not code-signed, so they cannot update themselves
 * (macOS only installs signed updates). Instead DinoDB asks GitHub for the
 * latest stable release and, when it is newer, tells the user and opens the
 * release page to download it.
 */

export const REPOSITORY_URL = 'https://github.com/imraheel/DinoDB';
export const RELEASES_URL = `${REPOSITORY_URL}/releases`;
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;
const LATEST_RELEASE_API = 'https://api.github.com/repos/imraheel/DinoDB/releases/latest';

const FIRST_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Only pages of DinoDB's own releases are ever opened in the browser. */
export function isReleasePageUrl(url: string): boolean {
  return url === RELEASES_URL || url.startsWith(`${RELEASES_URL}/`);
}

function releasePageFor(version: string, htmlUrl: unknown): string {
  return typeof htmlUrl === 'string' && isReleasePageUrl(htmlUrl)
    ? htmlUrl
    : `${RELEASES_URL}/tag/v${version}`;
}

export async function checkLatestRelease(
  fetchImpl: FetchLike,
  currentVersion: string
): Promise<UpdateCheckResult> {
  try {
    const response = await fetchImpl(LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `DinoDB/${currentVersion}`
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    // GitHub answers 404 while the repository has no stable (non-pre-release)
    // release yet, so there is nothing newer to offer.
    if (response.status === 404) return { status: 'current', latestVersion: currentVersion };
    if (!response.ok) {
      return { status: 'error', error: `GitHub responded with HTTP ${response.status}` };
    }
    const release = (await response.json()) as Record<string, unknown>;
    const tag = typeof release.tag_name === 'string' ? release.tag_name : '';
    const version = tag.replace(/^v/, '');
    const order = compareVersions(version, currentVersion);
    if (order === null || release.draft === true || release.prerelease === true) {
      return { status: 'error', error: `Unexpected latest release "${tag}"` };
    }
    if (order <= 0) return { status: 'current', latestVersion: version };
    const update: UpdateInfo = {
      version,
      currentVersion,
      url: releasePageFor(version, release.html_url),
      publishedAt: typeof release.published_at === 'string' ? release.published_at : ''
    };
    return { status: 'available', update };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: 'error', error: message };
  }
}

export interface UpdateServiceDeps {
  currentVersion: string;
  fetch: FetchLike;
  /** Whether automatic checks are on (Preferences). Manual checks always run. */
  isEnabled(): boolean;
  /** Called when an automatic or manual check finds a newer version. */
  onUpdateAvailable(update: UpdateInfo): void;
}

export class UpdateService {
  private available: UpdateInfo | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private pending: Promise<UpdateCheckResult> | null = null;

  constructor(private readonly deps: UpdateServiceDeps) {}

  /** Schedules the first automatic check shortly after startup, then daily. */
  start(): void {
    const automatic = () => {
      if (this.deps.isEnabled()) void this.check();
    };
    const first = setTimeout(automatic, FIRST_CHECK_DELAY_MS);
    const daily = setInterval(automatic, CHECK_INTERVAL_MS);
    first.unref?.();
    daily.unref?.();
    this.timers.push(first, daily);
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  /** The newer version found by the last check, if any. */
  latest(): UpdateInfo | null {
    return this.available;
  }

  /** Checks now; concurrent calls share one request. */
  check(): Promise<UpdateCheckResult> {
    if (this.pending !== null) return this.pending;
    this.pending = checkLatestRelease(this.deps.fetch, this.deps.currentVersion)
      .then((result) => {
        if (result.status === 'available') {
          const isNew = this.available?.version !== result.update.version;
          this.available = result.update;
          if (isNew) this.deps.onUpdateAvailable(result.update);
        } else if (result.status === 'current') {
          this.available = null;
        } else {
          console.warn('DinoDB: update check failed:', result.error);
        }
        return result;
      })
      .finally(() => {
        this.pending = null;
      });
    return this.pending;
  }
}
