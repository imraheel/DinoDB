<p align="center">
  <img src="./build/icon.png" alt="DinoDB app icon" width="96" height="96" />
</p>

<h1 align="center">DinoDB</h1>
<h3 align="center">A fast, native MongoDB client for the desktop.<br />Browse, query, and edit collections with ease.</h3>

<p align="center">
  <a href="#download">Install</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="./docs/guide.md">User Guide</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="#how-to-contribute">Contribute</a>
</p>

<p align="center">
  <img src="./.github/assets/screenshot.png" alt="DinoDB welcome screen in light and dark themes" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/imraheel/DinoDB/releases/latest"><img src="https://img.shields.io/github/v/release/imraheel/DinoDB?style=flat-square&color=2f8f4e" alt="Latest release" /></a>
  <a href="https://github.com/imraheel/DinoDB/releases"><img src="https://img.shields.io/github/downloads/imraheel/DinoDB/total?style=flat-square&color=2f8f4e" alt="Total downloads" /></a>
  <a href="https://github.com/imraheel/DinoDB/stargazers"><img src="https://img.shields.io/github/stars/imraheel/DinoDB?style=flat-square&color=2f8f4e" alt="GitHub stars" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--only-2f8f4e?style=flat-square" alt="License: GPL-3.0-only" /></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%C2%B7%20Windows-2f8f4e?style=flat-square" alt="Platform: macOS and Windows" />
  <img src="https://img.shields.io/badge/Electron-43-2f8f4e?style=flat-square&logo=electron&logoColor=white" alt="Electron 43" />
  <img src="https://img.shields.io/badge/TypeScript-5-2f8f4e?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />
</p>

## About

DinoDB is a free, open-source MongoDB desktop client for macOS and Windows. It brings connections, queries, document editing, and database tools into a native-feeling interface built with Electron, React, and TypeScript.

Queries, imports, and backups run in separate processes, so a slow one does not block the rest of the app. Connections and preferences stay on your computer, saved passwords are encrypted with your system's secure storage, and there is no telemetry.

## Highlights

- **Connect your way:** Save multiple MongoDB connections, including MongoDB Atlas (`mongodb+srv://`) and TLS, with SCRAM, X.509, AWS, GSSAPI, and PLAIN authentication. Paste a connection string to fill in the form.
- **Query with a familiar editor:** Use a Monaco-powered shell-style editor for reads, writes, aggregation, and explain plans.
- **Run full shell scripts:** Choose **Open in Shell** from a collection context menu to open a dedicated Mongosh editor and console, with Run/Stop controls and elapsed status.
- **Explore and edit data:** Browse databases and collections, inspect schema-aware results, and create, update, or delete documents.
- **Manage indexes:** See each index's keys, properties, and usage, and add, edit, hide, or drop indexes.
- **Move data between systems:** Import and export BSON, Extended JSON, Simple JSON, and CSV, with progress and cancellation controls.
- **Back up and restore databases:** Run `mongodump` and `mongorestore` through the app using bundled [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools), with optional custom executable paths.
- **Work your way:** Organize tabs and choose light, dark, or system appearance.

## Mongosh and bundled tools

Right-click a collection and choose **Open in Shell** to run full Mongosh scripts in a dedicated editor and console. The tab opens in the selected database. Use `print()` or `printjson()` to display results, **⌘/Ctrl+Enter** to run, and **Stop** to cancel. Each run starts a fresh shell session.

Installers include `mongosh`, `mongodump`, and `mongorestore`, so no separate tool installation is needed. Open **Preferences → Database Tools** to test the tools or select custom executable paths. Custom paths take precedence over bundled tools; installed tools are used when a bundled tool is unavailable.

**DinoDB Lite** installers (`DinoDB-Lite-…`) leave out these tools for a smaller download. Lite uses `mongosh`, `mongodump`, and `mongorestore` installed on your system, or the executables you select in **Preferences → Database Tools**.

## Supported platforms

| Platform                            | Release format   |
| ----------------------------------- | ---------------- |
| macOS 12+ (Intel and Apple silicon) | `.dmg`, `.zip`   |
| Windows 10/11 (x64)                 | `.exe` installer |
| Linux                               | Planned          |

## Download

Get DinoDB from [GitHub Releases](https://github.com/imraheel/DinoDB/releases). Choose the macOS `.dmg` or `.zip` (`arm64` for Apple silicon, `x64` for Intel), or the Windows `.exe` installer. The [Installation Guide](./docs/install.md) also covers verifying downloads and uninstalling.

### First launch

Release builds are not code-signed yet, so your system asks before opening them the first time:

- **macOS:** if macOS says DinoDB "cannot be opened" or "is damaged", open **System Settings → Privacy & Security** and choose **Open Anyway**. You can also run `xattr -dr com.apple.quarantine /Applications/DinoDB.app` in Terminal.
- **Windows:** if SmartScreen shows "Windows protected your PC", choose **More info → Run anyway**.

### Updates

DinoDB checks GitHub for a new version at startup and once a day, and shows a banner when one is available. Choose **Check for Updates…** in the DinoDB menu (macOS) or Help menu (Windows) to check now. To update, download the new installer and install it over the current version; your connections and settings are kept. You can turn off automatic checks in **Preferences → Advanced**. The check sends no data besides a standard request to the GitHub API.

### Logs

If something goes wrong, choose **Help → Show Logs** and attach `main.log` to your [bug report](https://github.com/imraheel/DinoDB/issues/new/choose). Passwords and connection-string credentials are removed from the log. See [Report a Bug](./docs/report-a-bug.md) for common fixes and what to check before posting.

## Build from source

You need Node.js 22 and pnpm 11. From a terminal:

```sh
git clone https://github.com/imraheel/DinoDB.git
cd DinoDB
pnpm install --frozen-lockfile
pnpm tools:prepare
pnpm dev
```

To create a production build, run `pnpm build`. To package the app, run `pnpm package:mac` on macOS or `pnpm package:win` on Windows. Add `:lite` (for example `pnpm package:mac:lite`) to package DinoDB Lite without the bundled MongoDB tools. Packages are written to `dist/`.

`pnpm tools:prepare` downloads and verifies the tools for your system. Initial preparation requires network access and `curl`, plus `unzip` on macOS or `tar` on Windows/Linux. Installer builds prepare the tools automatically for each target platform.

Tool versions and download checksums are listed in [the tool manifest](./scripts/mongodb-tools-manifest.json).

## Documentation

| Document                                | Description                                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| [User Guide](./docs/guide.md)           | Connections, queries, documents, indexes, Mongosh, import and export, backups, and shortcuts |
| [Installation Guide](./docs/install.md) | Choosing a file, first launch, checksums, updating, and uninstalling                         |
| [Report a Bug](./docs/report-a-bug.md)  | What to include, where the logs are, and common fixes                                        |
| [Changelog](./CHANGELOG.md)             | Version history ([releasing guide](./RELEASING.md))                                          |
| [Security Policy](./SECURITY.md)        | Reporting a vulnerability privately and how DinoDB protects your data                        |
| [Contributing](./CONTRIBUTING.md)       | Development setup, project layout, checks, and pull requests                                 |
| [Code of Conduct](./CODE_OF_CONDUCT.md) | Community standards and reporting                                                            |
| [ADRs](./docs/adr/README.md)            | Architecture decision records                                                                |

## How to contribute

Bug reports, ideas, documentation, and code contributions are welcome. Search [existing issues](https://github.com/imraheel/DinoDB/issues) before opening a new one, and see [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, project layout, checks, and pull request guidance. Please report security problems privately, as described in the [Security Policy](./SECURITY.md).

## License

DinoDB is licensed under the [GNU General Public License v3.0](./LICENSE) (`GPL-3.0-only`).

Bundled tools retain their upstream licenses and include third-party notices in the installer.

## DMCA notice

If you believe material in this repository or its GitHub Releases infringes your copyright, follow [GitHub's guide to submitting a DMCA takedown notice](https://docs.github.com/en/site-policy/content-removal-policies/guide-to-submitting-a-dmca-takedown-notice). Identify the copyrighted work and the specific repository or release URLs in your notice. GitHub's guide explains the remaining information required and the counter-notice process.
