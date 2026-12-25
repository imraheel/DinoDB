# Installing DinoDB

Download the latest version from [GitHub Releases](https://github.com/imraheel/DinoDB/releases/latest).

## Choose a file

| Platform                  | Full                         | Lite                              |
| ------------------------- | ---------------------------- | --------------------------------- |
| macOS 12+ (Apple silicon) | `DinoDB-<version>-arm64.dmg` | `DinoDB-Lite-<version>-arm64.dmg` |
| macOS 12+ (Intel)         | `DinoDB-<version>-x64.dmg`   | `DinoDB-Lite-<version>-x64.dmg`   |
| Windows 10/11 (64-bit)    | `DinoDB-Setup-<version>.exe` | `DinoDB-Lite-Setup-<version>.exe` |
| Linux                     | Planned                      | Planned                           |

The macOS builds also come as `.zip` files.

**Full or Lite?** The full edition includes `mongosh`, `mongodump`, and `mongorestore`, so Mongosh tabs, backups, and restores work straight away. Lite is a smaller download that uses the tools already installed on your computer. Everything else is the same.

## macOS

1. Open the `.dmg` and drag **DinoDB** into **Applications**.
2. Open DinoDB and allow it once, as described below.

### First-launch warning (Gatekeeper)

DinoDB isn't signed with an Apple Developer ID yet, so macOS may say that it "cannot be opened" or "is damaged".

- Try to open DinoDB, then go to **System Settings → Privacy & Security** and choose **Open Anyway**. On macOS 12, this is **System Preferences → Security & Privacy → General**.
- Or run this in Terminal:
  ```sh
  xattr -dr com.apple.quarantine /Applications/DinoDB.app
  ```

## Windows

Run the `.exe` installer. It installs for your user account.

### First-launch warning (SmartScreen)

DinoDB isn't code-signed yet, so SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

## Verify the download

Each release includes a `SHA256SUMS` file. Download it to the same folder as the installer, then compare:

- **macOS:**
  ```sh
  shasum -a 256 -c SHA256SUMS --ignore-missing
  ```
- **Windows (PowerShell):** compare the result with the matching line in `SHA256SUMS`.
  ```powershell
  Get-FileHash .\DinoDB-Setup-<version>.exe -Algorithm SHA256
  ```

## Update

DinoDB checks for a new version at startup and once a day, and shows a banner when there is one. To check now, choose **Check for Updates…** in the **DinoDB** menu (macOS) or the **Help** menu (Windows).

To update, download the new installer and install it over the current version. Your connections and settings are kept. You can turn off the automatic check in **Preferences → Advanced**.

## Uninstall

### macOS

1. Quit DinoDB and move it from **Applications** to the Trash.
2. _(Optional)_ To delete your connections and settings too, delete `~/Library/Application Support/DinoDB`.

### Windows

1. Quit DinoDB and uninstall it from **Settings → Apps**.
2. _(Optional)_ To delete your connections and settings too, delete `%APPDATA%\DinoDB`.

Deleting that folder can't be undone.

## Build from source

See [Build from source](../README.md#build-from-source).
