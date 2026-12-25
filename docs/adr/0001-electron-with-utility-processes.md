# 0001. Electron with separate processes for database work

- **Status:** Accepted
- **Date:** 2026-12-26 (records the design in place as of 1.0.1)

## Context

DinoDB is a desktop MongoDB client for macOS and Windows. Queries, imports, and backups can be slow or large, and they must not freeze the window or each other.

## Decision

Build the app with Electron, React, and TypeScript, and keep database work out of the main and interface processes:

- **Main process (`src/main/`):** windows, menus, IPC, and local storage in SQLite.
- **Utility processes (`src/utility/`):** run the MongoDB Node.js driver. Query and index tabs on the same connection share one process, and each import, export, backup, or restore gets its own.
- **MongoDB's own tools:** `mongosh`, `mongodump`, and `mongorestore` run as child processes for full scripts, backups, and restores.
- **Interface (`src/renderer/`):** sandboxed, with no Node.js access. It reaches the main process only through the bridge in `src/preload/`.

## Consequences

- A slow or crashed operation doesn't take the window down, and closing a tab can cancel its work.
- Sharing one process per connection uses less memory than one per tab, but tabs on that connection also share its fate if the process fails.
- Data has to be converted to pass between processes, and each new operation needs a typed message in `src/shared/`.
- Electron makes the download large. The Lite edition reduces it by leaving out the MongoDB tools.
