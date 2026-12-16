# AuthVault

An offline two-factor (2FA / TOTP) authenticator for your browser toolbar.
Generate codes on your device. Transfer accounts with a local QR code or an encrypted backup.

[Latest release](https://github.com/AliTaleshi/AuthVault/releases/latest) · [Changelog](CHANGELOG.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

> **Upgrading from 1.3.0 with a blank popup?** Download the Chromium ZIP manually and replace the extension files in the same folder. Reload the existing extension. Do not uninstall it, as that can delete the vault. Open each automatic-fill account and save its exact sites again to grant new permissions.

![AuthVault with demonstration accounts](docs/accounts.png)

**Contents:** [Features](#features) · [Install](#install) · [How to use](#how-to-use) · [Updating](#updating) · [Admin policies](#admin-policies) · [Privacy & security](#privacy--security) · [Development](#development)

## Features

| Feature | What it does |
|---|---|
| Offline TOTP codes | Standard 6/7/8-digit codes with a live countdown. Works with any site that supports authenticator apps. |
| Easy add | Scan a QR code from the current tab, from an image file or with your camera. You can also paste an `otpauth://` link or type the key. |
| Master password | Optional AES-256 encryption of all accounts, with auto-lock. |
| Click to copy | Click an account to copy its current code. |
| Fill | Confirm a one-time fill or allow automatic filling on an exact HTTPS host. |
| QR export | Reveal an account setup QR or save it as a PNG. |
| Search & pin | Search your accounts and pin favourites to the top. |
| Backup & import | Export encrypted or plaintext JSON. Import from a backup, a list of `otpauth://` links or a Google Authenticator export. |
| Update check | Check GitHub for a new version, then download it with a checksum verification. |
| Themes | Light and dark appearance. |

## Install

The Chromium package targets Chrome and compatible browsers. Firefox has a separate unsigned package. Safari conversion is experimental and requires macOS and Xcode.

| Browser | Minimum version | Package |
|---|---|---|
| Chrome, Edge, Brave, Opera, Vivaldi, Arc | Chromium 116 | `authvault-vX.Y.Z.zip` |
| Firefox | 128 | `authvault-firefox-vX.Y.Z.zip` |
| Safari | macOS with Xcode | Built from source (see below) |

### Chrome, Edge, Brave, Opera, Vivaldi, Arc

1. Download `authvault-vX.Y.Z.zip` from the [Releases page](https://github.com/AliTaleshi/AuthVault/releases), or clone this repository.
2. Unzip it to a folder you will keep, for example `Documents/AuthVault`. If you cloned the repo, use its `extension/` folder.
3. Open the extensions page: `chrome://extensions` (Chrome, Brave, Arc), `edge://extensions` (Edge), `opera://extensions` (Opera) or `vivaldi://extensions` (Vivaldi).
4. Turn on **Developer mode**, click **Load unpacked** and select the folder that contains `manifest.json`.
5. Pin AuthVault from the puzzle-piece (extensions) menu.

> Do not delete or move the folder afterwards. The browser loads the extension from it.

### Firefox

1. Download `authvault-firefox-vX.Y.Z.zip` and unzip it to a folder you will keep.
2. Open `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on**.
3. Select the `manifest.json` file in the folder.

> Firefox removes temporary add-ons when it restarts. A permanent install needs the zip signed by Mozilla (or Firefox Developer Edition / Nightly with `xpinstall.signatures.required` set to `false`). Optional site permissions are granted from the add-on's **Permissions** tab.

### Safari (Mac)

Requires Xcode. Safari only loads extensions wrapped in an app.

1. Run `bash scripts/build-safari.sh`. It creates an Xcode project in `dist/safari`.
2. Open the project in Xcode and press **Run**.
3. In Safari, choose **Settings > Developer > Allow unsigned extensions** (turn on the Develop menu in **Settings > Advanced** first), then enable AuthVault in **Settings > Extensions**.

> Unsigned extensions must be allowed again after each Safari restart. For a permanent install, sign the app with an Apple developer account.

### Known differences

- **In-app updates** download the Chromium zip. On Firefox and Safari, update by installing the new package.
- **Admin policies** use the browser's managed storage. Firefox and Safari handle policies differently, so treat them as Chromium only for now.
- **Camera scanning** needs camera permission in the browser. Safari may ask each time.

## How to use

### Add an account
Click **Add account** in the main list and choose a method.

- **Scan the current tab:** open the page that shows the QR code, then click *Scan this page*.
- **Upload a QR image:** choose a screenshot or saved image.
- **Camera:** point your camera at the QR code.
- **Paste an `otpauth://` link** or **type the secret key** by hand, and fill in the issuer (e.g. GitHub) and account name.

A live code preview appears while you type, so you can check it before saving. Under *Advanced* you can change the algorithm (SHA1/SHA256/SHA512), the number of digits and the period. The defaults suit almost every site.

### Get a code
Click the code to copy it, then paste it into the site. Alternatively, click **Fill** and confirm the displayed HTTPS host to fill an empty verification field. The ring around the code shows how long it stays valid, and turns red when it is about to change.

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

Automatic fill works on the top-level page of the exact HTTPS hosts listed, on the default port. List subdomains separately. It requires an unlocked vault and a single matching account. Use **Fill** when multiple accounts share a site. To turn it off, untick the box. You can also remove the site permission under the extension's details in `chrome://extensions`.

### Export a QR code
1. Click **QR** below the account and confirm **Reveal QR**.
2. Scan it with another authenticator. Choose **Save PNG** only if you need a file.
3. Check that the codes agree before removing the original account.

Anyone with the image can generate future codes. Keep it private. Use an encrypted backup for multiple accounts.

### Export, import and backup
- **Settings → Encrypted backup** creates a password-protected JSON file. Keep its password separately. It is independent of your vault password.
- **Export plaintext** creates a readable file after a warning, even if your vault is encrypted.
- **Import** accepts encrypted or plaintext backups, lists of otpauth links and Google Authenticator exports. Use files up to 10 MB. Exact duplicates are skipped. Site permissions are never restored from a backup.
- **Move devices** by restoring an encrypted backup and verifying the accounts before deleting any originals.

### Erase everything
*Settings → Danger zone → Erase all data* removes accounts, settings, pending scans and optional site permissions. It cannot be undone. Delete downloaded backups and QR images separately.

## Updating
1. Open **Settings → Updates** and click **Check for updates**.
2. If a newer version exists, click **Download vX.Y.Z**. AuthVault downloads the zip and checks it against the SHA-256 hash GitHub published. A failed check discards the file. If no hash is published, the extension offers the release page instead.
3. Replace the extension files in the existing unpacked folder. Keep the same path and browser profile.
4. Click **Reload extension**. Your accounts are kept, because they are stored in Chrome and not in that folder.

Chrome does not let an extension replace its own files, so step 3 is manual.

## Admin policies
Organisations can manage AuthVault with Chrome's managed storage (see [managed_schema.json](extension/managed_schema.json)).

| Policy | Values | Effect |
|---|---|---|
| `autofillMode` | `enabled`, `clickOnly`, `disabled` | Controls whether auto-fill is allowed. |
| `autoLockMinutes` | 1–1440 | Forces an auto-lock time. |
| `updateChannel` | `stable`, `prerelease`, `disabled` | Which releases the update check looks at, or hides it. |
| `allowExport` | true / false | Controls JSON and QR export. |
| `requireMasterPassword` | true / false | Requires encryption before accounts can be added. |

## Privacy & security
- Only user-initiated update checks and release downloads contact GitHub.
- No accounts, analytics or telemetry.
- With a master password, your accounts are encrypted with AES-256 and the password is never stored.
- Automatic fill requests optional site permissions. Chromium release downloads may also request temporary GitHub access. See the [threat model](docs/THREAT_MODEL.md) and [deployment guide](docs/ENTERPRISE.md).

## Development

Use Node.js 24, npm, Bash, zip, unzip and shasum.

```bash
npm ci --ignore-scripts
npm test
npm run build
npx playwright install chromium --no-shell
npm run test:browser
```

The build validates the version, manifest, JavaScript syntax and vendored QR encoder, then creates Chromium and Firefox ZIPs and SHA256SUMS in dist/. The browser test uses a disposable profile and synthetic accounts.

For a release, update the version in extension/manifest.json and synchronize package.json and package-lock.json. Verify both archives, tag the tested commit and attach the archives and SHA256SUMS to the GitHub release. See [Contributing](CONTRIBUTING.md).

## License
[MIT](LICENSE). The bundled [jsQR decoder](extension/lib/jsQR.LICENSE) is Apache-2.0 licensed. The [QR encoder](extension/lib/qrcode.LICENSE) is MIT licensed.
