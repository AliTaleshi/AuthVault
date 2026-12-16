# AuthVault

Generate two-factor authentication codes (TOTP) offline from your browser toolbar. No sign-up, cloud sync, or tracking.

**[Download the latest release](https://github.com/AliTaleshi/AuthVault/releases/latest)** · [User guide](docs/GUIDE.md) · [What’s new](CHANGELOG.md)

<img src="docs/accounts.png" width="285" alt="AuthVault showing three demo accounts with countdowns, Fill and QR buttons">

## Install

Download the ZIP for your browser and unzip it into a folder you’ll keep.

- **Chrome, Edge, Brave and other Chromium browsers (116+)** — Open your browser’s extensions page, enable **Developer mode**, then choose **Load unpacked** and select the folder.
- **Firefox 128+** — Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Firefox removes the unsigned add-on on restart.
- **Safari** — [Experimental setup](docs/GUIDE.md#safari-mac) requires macOS and Xcode.

## Your first account

1. **Protect your vault.** In **Settings**, set a master password to enable encryption and auto-lock. Without one, your keys are stored unencrypted.
2. **Add an account.** Scan a QR code from a tab, image, or camera. You can also paste a setup link or enter the secret key.
3. **Sign in.** Click a code to copy it, or choose **Fill** and confirm the website. You can enable automatic fill for individual HTTPS sites.

To transfer one account, choose **QR** and scan it with another authenticator. **Keep the QR private.** Anyone with it can generate future codes.

For all accounts, use **Settings → Encrypted backup**. Save the backup password separately. AuthVault can’t recover forgotten passwords.

## Updating

**Keep your existing installation.** Uninstalling can delete your vault. On Chromium, replace the files in the same folder and reload the extension.

If v1.3.0 shows a blank popup, download the ZIP manually. After upgrading, re-save your auto-fill sites to approve each exact hostname.

[Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Admin policies](docs/ENTERPRISE.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
