# Threat model

The master password protects the stored account list against offline inspection of browser storage. AuthVault uses PBKDF2-SHA256 with 600,000 iterations and a random 16-byte salt to derive an AES-256-GCM key. Each write uses a fresh 12-byte IV. Encrypted backups have their own password, salt and IV.

While unlocked, AuthVault needs access to account secrets. An attacker controlling the browser, device, extension files, or an unlocked session may read them. Same-device TOTP offers less isolation than a separate device. Use a separate authenticator or hardware security key where independent factors are required.

Explicit filling requires confirmation of the HTTPS host. Automatic filling requires a matching top-level host, one eligible account and a browser permission. Only enable it on sites you trust. A site's scripts can read filled codes. Clipboard managers, screen sharing and synced download folders may retain copies.

Updates are manual. A matching GitHub SHA-256 digest verifies the downloaded bytes against the release metadata. It cannot independently establish publisher identity or protect against a compromised publishing account.
