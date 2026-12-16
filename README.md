# AuthVault

A private, offline two-factor (2FA / TOTP) authenticator that lives in your Chrome toolbar.
Your codes are generated on your device. Your secret keys are never sent anywhere.

**Contents:** [Features](#features) · [Install](#install) · [How to use](#how-to-use) · [Updating](#updating) · [Admin policies](#admin-policies) · [Privacy & security](#privacy--security) · [Development](#development)

## Features

| Feature | What it does |
|---|---|
| Offline TOTP codes | Standard 6/7/8-digit codes with a live countdown. Works with any site that supports authenticator apps. |
| Easy add | Scan a QR code from the current tab, from an image file or with your camera. You can also paste an `otpauth://` link or type the key. |
| Master password | Optional AES-256 encryption of all accounts, with auto-lock. |
| Click to copy | Click an account to copy its current code. |
| Auto-fill | Optionally fill the code on the sites you choose. |
| Search & pin | Search your accounts and pin favourites to the top. |
| Backup & import | Export to JSON. Import from a backup, a list of `otpauth://` links or a Google Authenticator export. |
| Update check | Check GitHub for a new version, then download it with a checksum verification. |
| Themes | Light and dark appearance. |

## Install

AuthVault is installed from source in Chrome (116 or newer).

1. Download the latest zip from the [Releases page](https://github.com/AliTaleshi/AuthVault/releases), or clone this repository.
2. Unzip it to a folder you will keep, for example `Documents/AuthVault`. If you cloned the repo, use its `extension/` folder.
3. Open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Click the puzzle-piece icon in the toolbar and pin AuthVault.

> Do not delete or move the folder afterwards. Chrome loads the extension from it.

## How to use

### Add an account
Click **+** in the main list, then pick one method:

- **Scan the current tab:** open the page that shows the QR code, then click *Scan this tab*.
- **Upload a QR image:** choose a screenshot or saved image.
- **Camera:** point your camera at the QR code.
- **Paste an `otpauth://` link** or **type the secret key** by hand, and fill in the issuer (e.g. GitHub) and account name.

A live code preview appears while you type, so you can check it before saving. Under *Advanced* you can change the algorithm (SHA1/SHA256/SHA512), the number of digits and the period. The defaults suit almost every site.

### Get a code
Click an account card to copy its current code, then paste it into the site. The ring around the code shows how long it stays valid, and turns red when it is about to change.

### Search, pin, edit and delete
- **Search:** the search box appears once you have four or more accounts.
- **Pin (star):** keeps an account at the top of the list.
- **Edit (pencil):** change names, the key or the options.
- **Delete (bin):** asks for confirmation first. Make a backup before you delete anything you cannot recover.

### Protect with a master password
1. Open **Settings** (gear icon).
2. Under the master-password option, choose **Set password** and pick one of at least 8 characters.
3. Choose an **Auto-lock** time. After that much inactivity, AuthVault locks and asks for the password.
4. Use **Lock now** (padlock icon) any time.
5. You can **Change password** or remove encryption from the same place.

> There is no password recovery. If you forget it, the accounts cannot be decrypted. Keep a backup.

### Auto-fill on specific sites
1. Edit an account (or create one) and tick **Auto-fill codes on specific sites**.
2. Enter the sites, separated by commas, for example `github.com, gist.github.com`.
3. Save. Chrome asks you to allow AuthVault on those sites. If you decline, auto-fill stays off.

From then on, when a page on one of those sites asks for a verification code, AuthVault fills it in for you. Auto-fill only runs on the sites you listed, over HTTPS. To turn it off, untick the box. You can also remove the site permission under the extension's details in `chrome://extensions`.

### Export, import and backup
- **Export:** *Settings → Export* saves `authvault-backup-<date>.json`. It contains your secret keys in plain text, so store it somewhere safe.
- **Import:** *Settings → Import*, then choose a backup file, a text file of `otpauth://` links, or a Google Authenticator export. Duplicates are skipped.
- **Move to another computer:** export, install AuthVault there, then import.

### Erase everything
*Settings → Danger zone → Erase all data* removes all accounts and settings from this browser. It cannot be undone.

## Updating
1. Open **Settings → Updates** and click **Check for updates**. This is the only time AuthVault contacts GitHub.
2. If a newer version exists, click **Download vX.Y.Z**. AuthVault downloads the zip and checks it against the SHA-256 hash GitHub published. A file that fails the check is discarded, and a release with no published hash produces a warning.
3. Unzip the file over your AuthVault folder and replace the old files.
4. Click **Reload extension**. Your accounts are kept, because they are stored in Chrome and not in that folder.

Chrome does not let an extension replace its own files, so step 3 is manual.

## Admin policies
Organisations can manage AuthVault with Chrome's managed storage (see [managed_schema.json](extension/managed_schema.json)).

| Policy | Values | Effect |
|---|---|---|
| `autofillMode` | `enabled`, `clickOnly`, `disabled` | Controls whether auto-fill is allowed. |
| `autoLockMinutes` | 1–1440 | Forces an auto-lock time. |
| `updateChannel` | `stable`, `prerelease`, `disabled` | Which releases the update check looks at, or hides it. |
| `allowExport` | true / false | Shows or hides the Export button. |
| `requireMasterPassword` | true / false | Requires encryption before accounts can be added. |

## Privacy & security
- AuthVault makes no network requests, except the update check when you click it.
- No accounts, analytics or telemetry.
- With a master password, your accounts are encrypted with AES-256 and the password is never stored.
- Requested site permissions are optional and are asked for one site at a time, only when you enable auto-fill.

## Development
```bash
npm install
npm test        # run the unit tests
npm run build   # creates dist/authvault-v<version>.zip
```

To publish a release, bump the version in `extension/manifest.json` and `package.json`, run `npm run build`, push a tag (`git tag vX.Y.Z && git push origin vX.Y.Z`) and attach the zip to a GitHub release.

## License
[MIT](LICENSE). The bundled `jsQR` library is under its own license: `extension/lib/jsQR.LICENSE`.
