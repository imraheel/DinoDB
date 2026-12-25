# Report a Bug & Troubleshooting

> **Security issue?** Don't open a public issue. Follow the [Security Policy](../SECURITY.md) to report it privately.

## Before opening an issue

1. Check that you're on the [latest release](https://github.com/imraheel/DinoDB/releases/latest).
2. Look through the [common problems](#common-problems) below.
3. Search the [existing issues](https://github.com/imraheel/DinoDB/issues).

## What to include

Open a [bug report](https://github.com/imraheel/DinoDB/issues/new/choose) with:

- The DinoDB version (**About DinoDB**, or the bottom of the welcome screen) and edition (full or Lite)
- Your operating system and version, and on a Mac whether it is Intel or Apple silicon
- Your MongoDB server version, if the problem involves a connection
- Steps to reproduce, what you expected, and what happened
- The exact error message, and screenshots if they help

## Find the log

Choose **Help → Show Logs** and attach `main.log`. If the app doesn't open, the file is in:

- **macOS:** `~/Library/Application Support/DinoDB/logs/`
- **Windows:** `%APPDATA%\DinoDB\logs\`

When `main.log` passes 2 MB, it is renamed to `main.old.log` and a new one is started.

## Remove private data first

DinoDB removes passwords and connection string credentials from the log, but read it before you post it. In logs and screenshots, check for:

- Host names, IP addresses, and Atlas cluster names
- Usernames, passwords, and connection strings
- Database and collection names, if they are private
- Documents and query results

Don't attach `dinodb.db`. It contains your saved connections.

## Common problems

**macOS or Windows blocks the app.** See the first-launch steps for [macOS](./install.md#first-launch-warning-gatekeeper) or [Windows](./install.md#first-launch-warning-smartscreen).

**"Connection strings with several hosts are not supported yet".** Use one host of the replica set. For Atlas, use the `mongodb+srv://` string.

**A host with a port is rejected.** Enter only the host name in **Host**, and the port in **Port**.

**A server with a self-signed certificate is refused.** Add the certificate authority in **Extra URI options**, for example `{"tlsCAFile":"/path/to/ca.pem"}`. **Allow invalid certificates** also works, but it turns off the check that you reached the right server.

**A query times out.** Raise **Query timeout** in **Preferences → Advanced** (up to 300,000 ms), or use **Explain** to see whether it needs an index.

**"Unsupported method" in the query bar.** The query bar supports [these methods](./guide.md#supported-methods). For anything else, right-click the collection and choose **Open in Shell**.

**Mongosh, backup, or restore says a tool is missing.** Open **Preferences → Database Tools** and choose **Test tools**. Lite doesn't include the tools, so install them or select them with **Browse…**.

**A saved password is missing.** If the system's secure storage was reset, DinoDB can't decrypt the password. Edit the connection and enter it again.

**DinoDB can't open its local database after an update.** Before each database upgrade, a copy named `dinodb.db.backup-v<N>` is saved next to `dinodb.db`. Keep both files and open an issue with the error message.
