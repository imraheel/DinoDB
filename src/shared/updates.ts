export interface UpdateInfo {
  /** The newer version, without a leading "v". */
  version: string;
  /** The version currently running. */
  currentVersion: string;
  /** The GitHub release page to download it from. */
  url: string;
  publishedAt: string;
}

export type UpdateCheckResult =
  | { status: 'available'; update: UpdateInfo }
  | { status: 'current'; latestVersion: string }
  | { status: 'error'; error: string };
