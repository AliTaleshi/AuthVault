# AuthVault

Private, offline 2FA (TOTP) authenticator for Chrome. Codes are generated locally; secrets never leave your browser. Optional master-password encryption.

## Install (developer mode)
1. Download or clone this repo.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.

## Development
```
npm install
npm test        # run unit tests
npm run build   # creates dist/authvault-v<version>.zip
```

## License
[MIT](LICENSE). Bundled `jsQR` is under its own license: `extension/lib/jsQR.LICENSE`.
