# Security Policy

DinoDB holds your MongoDB connections, saved passwords, and access to your data, so security reports are taken seriously. Thank you for helping keep DinoDB and its users safe.

## Supported versions

Security fixes go into the latest release only. Please check that a problem still happens on the [latest release](https://github.com/imraheel/DinoDB/releases/latest) before reporting it.

| Version        | Supported |
| -------------- | --------- |
| Latest release | Yes       |
| Older releases | No        |

## Reporting a vulnerability

**Please don't open a public issue or pull request for a security problem.**

Report it privately through GitHub instead:

1. Go to the [Security tab](https://github.com/imraheel/DinoDB/security) of this repository.
2. Click **Report a vulnerability**.
3. Describe the problem and submit. Only the maintainers can see the report.

Please include:

- What the problem is and what an attacker could do with it
- Steps to reproduce, or a proof of concept
- The DinoDB version, the edition (full or Lite), and your operating system and its version
- Any logs or screenshots that help, with connection strings, host names, passwords, and documents removed

You'll get a reply within a few days. Once the problem is confirmed, a fix is released as soon as practical, and you'll be credited in the release notes unless you'd rather not be. Please give us a chance to release the fix before you share details publicly.

## Scope

Reports are especially welcome about:

- **Saved secrets:** passwords or other connection secrets ending up in plain files, logs, process arguments, or the user interface
- **Connections:** crafted connection settings that send credentials to the wrong server or weaken TLS without the user choosing it
- **The query bar:** a filter, document, or pipeline that runs as code instead of being parsed
- **Untrusted data:** documents, database names, or imported files that run code or reach the app's internal commands
- **Import, export, and backups:** writing files outside the location you chose, or CSV exports that spreadsheets run as formulas
- **MongoDB tools:** getting DinoDB to run an executable the user didn't choose, or bundled tools that don't match their pinned checksums

These are known and out of scope:

- The installers aren't code-signed yet, so macOS Gatekeeper and Windows SmartScreen warn on first launch.
- Scripts you run in a **Mongosh** tab run on your computer with your permissions. That is how `mongosh` works, so only run scripts you trust.
- Connections where you turned on **Allow invalid certificates**.
- Someone who can already use your unlocked computer as you.
- Problems in a dependency that don't affect DinoDB. Please report those to the dependency's project.

## How DinoDB protects your data

- **Saved secrets:** passwords, auth mechanism properties, and extra URI options are encrypted before they are stored, using the macOS Keychain or Windows data protection (DPAPI). Saved passwords are never sent back to the user interface. Other connection details, such as host and username, are stored unencrypted in the same local database.
- **Local files:** the database is readable only by your user account.
- **Queries:** the query bar parses filters, documents, and pipelines as data and never runs them as JavaScript.
- **MongoDB tools:** bundled tools are checked against pinned SHA-256 checksums when the installers are built. Credentials are passed to them in private temporary files, not in process arguments, and the files are deleted afterwards.
- **Logs:** passwords and connection string credentials are removed before anything is written.
- **The app itself:** the interface runs sandboxed, can't open other pages, and is denied browser permissions other than writing to the clipboard. Release builds check the integrity of the app's code at startup.
- **Network:** DinoDB connects to the servers you add and, unless you turn it off, asks GitHub for the latest version. It has no telemetry.
