# Releasing DinoDB

Releases are built by GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml)) and created as drafts on [GitHub Releases](https://github.com/imraheel/DinoDB/releases). Pushing a version tag starts the workflow.

## Versioning

DinoDB follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (`MAJOR.MINOR.PATCH`).

- A normal tag, such as `v1.1.0`, creates a draft release.
- A tag containing `-`, such as `v1.1.0-beta.1`, creates a draft pre-release.

## Creating a release

1. Set `version` in [package.json](./package.json) to the new version.
2. In [CHANGELOG.md](./CHANGELOG.md), rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` and add a new, empty `## [Unreleased]` heading above it. This section becomes the release notes.
3. Run the checks:
   ```sh
   pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build
   ```
4. Commit and push:
   ```sh
   git commit -am "Release X.Y.Z"
   git push origin main
   ```
5. Tag the commit and push the tag:
   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
6. When the workflow finishes, review the draft release: the notes, the files, and `SHA256SUMS`. Install and open at least one macOS and one Windows build.
7. Click **Publish release**.

Installed copies only see published releases. They check at startup and once a day, then show a banner with the new version.

## What the workflow runs

1. **`check` (Ubuntu):** confirms that the tag matches `package.json` and that `CHANGELOG.md` has a section for the version, then runs the type check, lint, format check, and tests.
2. **`build` (macOS and Windows):** builds the full and Lite editions.

   | Platform              | Full                                    | Lite                                         |
   | --------------------- | --------------------------------------- | -------------------------------------------- |
   | macOS (Apple silicon) | `DinoDB-<version>-arm64.dmg` and `.zip` | `DinoDB-Lite-<version>-arm64.dmg` and `.zip` |
   | macOS (Intel)         | `DinoDB-<version>-x64.dmg` and `.zip`   | `DinoDB-Lite-<version>-x64.dmg` and `.zip`   |
   | Windows (x64)         | `DinoDB-Setup-<version>.exe`            | `DinoDB-Lite-Setup-<version>.exe`            |

3. **`release` (Ubuntu):** runs only when every build succeeds. It takes the notes from `CHANGELOG.md`, creates `SHA256SUMS`, and uploads everything to one draft release. Running it again for the same tag replaces the files.

The builds aren't code-signed or notarized yet.

## Building installers locally

```sh
pnpm package:mac        # macOS, full
pnpm package:mac:lite   # macOS, Lite
pnpm package:win        # Windows, full
pnpm package:win:lite   # Windows, Lite
```

Files are written to `dist/`. Nothing is uploaded.

## Before upgrading Electron

DinoDB supports macOS 12, and Electron 43 is the last major version that does. See [ADR 0003](./docs/adr/0003-stay-on-electron-43-for-macos-12.md) before moving to Electron 44 or later.
