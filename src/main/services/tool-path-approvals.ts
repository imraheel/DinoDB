import { normalizeToolPath, type DatabaseToolsPaths } from '../../shared/database-tools';

const TOOL_PATH_KEYS = ['mongodumpPath', 'mongorestorePath', 'mongoshPath'] as const;

/**
 * Tracks which executable paths the user approved for the MongoDB tools.
 *
 * The main process runs these executables, so it must not trust a path just
 * because the renderer sent it. A path is approved when the user picks it in
 * the native file dialog (`databaseTools:browse`, which the renderer cannot
 * drive) or when it was already saved in settings. An empty path means
 * "automatic detection" and is always allowed.
 */
export class ToolPathApprovals {
  private readonly approved = new Set<string>();

  approve(path: string): void {
    const normalized = normalizeToolPath(path);
    if (normalized !== '') this.approved.add(normalized);
  }

  approveAll(paths: Partial<DatabaseToolsPaths>): void {
    for (const key of TOOL_PATH_KEYS) {
      const value = paths[key];
      if (typeof value === 'string') this.approve(value);
    }
  }

  isApproved(path: unknown): boolean {
    const normalized = normalizeToolPath(path);
    return normalized === '' || this.approved.has(normalized);
  }

  /** Throws unless every tool path present in `paths` is approved. */
  assertApproved(paths: Partial<DatabaseToolsPaths>): void {
    for (const key of TOOL_PATH_KEYS) {
      if (!(key in paths)) continue;
      if (!this.isApproved(paths[key])) {
        const tool = key.replace(/Path$/, '');
        throw new Error(`Choose the ${tool} executable with Browse… in Preferences.`);
      }
    }
  }
}
