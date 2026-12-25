# DinoDB User Guide

To install DinoDB, see the [Installation Guide](./install.md). If something goes wrong, see [Report a Bug & Troubleshooting](./report-a-bug.md).

Shortcuts are written for macOS. On Windows, use `Ctrl` in place of `⌘`.

## Contents

- [Connections](#connections)
- [Databases and collections](#databases-and-collections)
- [Queries](#queries)
- [Documents](#documents)
- [Indexes](#indexes)
- [Mongosh scripts](#mongosh-scripts)
- [Import and export](#import-and-export)
- [Back up and restore a database](#back-up-and-restore-a-database)
- [Tabs](#tabs)
- [Preferences](#preferences)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Where DinoDB keeps your data](#where-dinodb-keeps-your-data)

## Connections

Press `⌘N` to create a connection, or `⌘O` to open the Connection Manager, where you can connect, edit, duplicate, and delete saved connections.

The quickest way to fill in the form is **Fill from connection string**: paste a `mongodb://` or `mongodb+srv://` string and choose **Fill**. Strings with several hosts aren't supported yet, so use one host of the replica set. Choose **Test connection** before you save.

| Field                              | Notes                                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| **Host** and **Port**              | Put the port in its own field, not after the host name                                 |
| **DNS seed list (mongodb+srv://)** | For MongoDB Atlas. The port is hidden and TLS is always on                             |
| **Default database**               | Optional                                                                               |
| **Color**                          | Tints the connection in the sidebar and marks its tabs, for example red for production |
| **Mechanism**                      | SCRAM (default), X.509, AWS, GSSAPI, or PLAIN                                          |
| **Auth source** and **properties** | Properties are a JSON object, such as `{"SERVICE_NAME":"mongodb"}`                     |
| **Use TLS**                        | Turns on TLS for `mongodb://` connections                                              |
| **Allow invalid certificates**     | For self-signed servers. It turns off certificate checks, so avoid it where you can    |
| **Extra URI options**              | A JSON object, such as `{"replicaSet":"rs0","tlsCAFile":"/path/to/ca.pem"}`            |

Saved passwords are encrypted with your system's secure storage. When you edit a connection, leave the password field empty to keep the saved one.

## Databases and collections

Connected servers appear in the sidebar. Use the search field to filter databases and collections, and `⌘B` to hide or show the sidebar. Right-click an item for its actions:

- **Connection:** refresh, add a database, edit the connection, or disconnect
- **Database:** add a collection, back up, restore, or drop the database
- **Collection:** open it, open it in a shell, view indexes, rename, duplicate, import, export, clear, or drop it

MongoDB only keeps a database that has a collection, so **Add database…** also asks for the name of its first collection.

## Queries

Open a collection to get a query tab. Write a query and press `⌘⏎`:

```js
db.getCollection('orders')
  .find({ status: 'open', total: { $gt: 100 } })
  .sort({ createdAt: -1 })
  .limit(20);
```

You can also enter only a filter, such as `{ status: 'open' }`.

- **Run** runs the query at the cursor, or the selected text.
- **Run all** runs every statement in the editor.
- **Explain** shows the plan and execution statistics for the query at the cursor. You can also add `.explain()` to `find`, `findOne`, or `aggregate`.
- **Skip**, **Limit**, and the arrows move through the results.

### Supported methods

`find`, `findOne`, `countDocuments`, `aggregate`, `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany`, and `createIndex`.

`find` accepts `.sort()`, `.skip()`, and `.limit()`. Update and replace methods accept `{ upsert: true }`.

Values can use `ObjectId`, `ISODate`, `Date`, `RegExp`, `NumberInt`, `NumberLong`, `NumberDecimal`, `Timestamp`, `UUID`, `BinData`, `MinKey`, and `MaxKey`.

The query bar reads queries as data and doesn't run JavaScript, so variables, functions, and loops don't work there. Use a [Mongosh script](#mongosh-scripts) for those.

> Write methods run as soon as you run them. There is no undo.

## Documents

Results appear in a table. Drag a column edge to resize it, or double-click the edge to reset it. Select a row, or several, then right-click or use a shortcut:

- `F3` to view and `⌘J` to edit the selected document
- `⌘D` to insert a document
- `⇧⌫` (`Shift+Delete` on Windows) to delete the selected documents, after a confirmation
- `⌘C` to copy the cell or row, and `⇧⌘C` to copy the document as JSON

## Indexes

Right-click a collection and choose **View Indexes…** to see each index's keys, properties, and usage. From here you can add, edit, hide, unhide, and drop indexes.

## Mongosh scripts

Right-click a collection and choose **Open in Shell** for a full `mongosh` editor and console, opened in that database.

- Press `⌘⏎` or choose **Run script** to run, and **Stop** to cancel.
- Use `print()` or `printjson()` to show results.
- Each run starts a fresh shell, so variables aren't kept between runs.
- Scripts stop at the **Query timeout** set in Preferences.
- The console keeps the most recent output, about 64,000 characters.

Scripts run on your computer with your permissions. Only run scripts you trust.

## Import and export

Right-click a collection and choose **Import data…** or **Export collection…**. To export part of a collection, run a query and use **Export…** above the results, for either the selected rows or every result of the query.

| Format            | Best for                             | MongoDB types                                                                |
| ----------------- | ------------------------------------ | ---------------------------------------------------------------------------- |
| **Extended JSON** | Moving data between databases        | Kept                                                                         |
| **BSON**          | Moving data between databases        | Kept. Import takes an uncompressed collection file                           |
| **Simple JSON**   | Reading data or using it in programs | ObjectIds, dates, and large numbers become text, and stay text when imported |
| **CSV**           | Spreadsheets                         | Everything becomes text. Nested values are written as JSON                   |

Imports add documents and keep existing `_id` values. If an import fails or you cancel it, documents already inserted stay in the collection. A cancelled export is discarded.

Extended JSON imports accept a single object, an array, or one document per line.

## Back up and restore a database

These use `mongodump` and `mongorestore`. The full edition includes them; Lite uses the ones installed on your computer.

**Back up:** right-click a database, choose **Back Up Database…**, then pick a location. You can compress the archive with gzip. If other programs write to the database during the backup, it isn't a snapshot of a single moment.

**Restore:** right-click a database, choose **Restore Database…**, then select an archive file or a dump directory. Enter the database name used in the backup, the destination name, and a mode:

| Mode                                 | What it does                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| **Create new database**              | Stops if the destination already exists. The safest choice                        |
| **Insert into existing collections** | Adds the backed-up documents to what is there                                     |
| **Replace backed-up collections**    | Replaces collections that are in the backup and leaves other collections in place |

Changes aren't rolled back if a restore fails or is cancelled, so check the destination before you try again.

## Tabs

Drag tabs to reorder them. Right-click a tab to pin, rename, color, or close it, or to close the other tabs. Closing a tab cancels its running queries.

## Preferences

Press `⌘,` to open Preferences.

- **Appearance:** light, dark, or system theme, accent color, fonts, and font sizes
- **Keymap:** the list of shortcuts, which can't be changed yet
- **Database Tools:** test `mongodump`, `mongorestore`, and `mongosh`, or choose your own with **Browse…**. DinoDB uses your choice first, then the bundled tools, then installed ones. It needs Database Tools 100.3.0 or later and Mongosh 2.0.0 or later
- **Advanced:** query timeout (1,000 to 300,000 ms, 30,000 by default), default row limit (1 to 1,000, 50 by default), and automatic update checks

## Keyboard shortcuts

| Action                        | macOS            | Windows                      |
| ----------------------------- | ---------------- | ---------------------------- |
| Run query at cursor           | `⌘⏎`             | `Ctrl+Enter`                 |
| Toggle line comment           | `⌘/`             | `Ctrl+/`                     |
| Toggle block comment          | `⇧⌘/`            | `Ctrl+Shift+/`               |
| Refresh results               | `⌘R`             | `Ctrl+R`                     |
| Insert document               | `⌘D`             | `Ctrl+D`                     |
| View selected document        | `F3`             | `F3`                         |
| Edit selected document        | `⌘J`             | `Ctrl+J`                     |
| Delete selected document      | `⇧⌫`             | `Shift+Delete`               |
| Copy document as JSON         | `⇧⌘C`            | `Ctrl+Shift+C`               |
| Copy cell or row              | `⌘C`             | `Ctrl+C`                     |
| New connection                | `⌘N`             | `Ctrl+N`                     |
| Connection Manager            | `⌘O`             | `Ctrl+O`                     |
| Preferences                   | `⌘,`             | `Ctrl+,`                     |
| Toggle sidebar                | `⌘B`             | `Ctrl+B`                     |
| Close tab                     | `⌘W`             | `Ctrl+W`                     |
| Close window                  | `⇧⌘W`            | `Ctrl+Shift+W`               |
| Reset zoom, zoom in, zoom out | `⌘0`, `⌘+`, `⌘-` | `Ctrl+0`, `Ctrl++`, `Ctrl+-` |
| Quit                          | `⌘Q`             | `Ctrl+Q`                     |

## Where DinoDB keeps your data

- **macOS:** `~/Library/Application Support/DinoDB/`
- **Windows:** `%APPDATA%\DinoDB\`

| File                    | Contents                                                  |
| ----------------------- | --------------------------------------------------------- |
| `dinodb.db`             | Connections and settings. Passwords are encrypted         |
| `dinodb.db.backup-v<N>` | A copy saved before DinoDB upgrades the database's format |
| `logs/main.log`         | The app log, with credentials removed                     |

Encrypted passwords can only be read on the computer and user account that saved them. If you copy `dinodb.db` to another computer, you'll need to enter them again.
