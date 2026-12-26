# Privacy

AuthVault generates TOTP codes, scans images, creates QR codes and encrypts backups locally. It has no analytics, account service or cloud sync. Checking for updates contacts the GitHub Releases API. Downloading an update contacts GitHub and its release asset service. They receive normal network metadata such as your IP address.

Accounts live in local extension storage. Without a master password, this includes readable secret keys. Encryption protects the account list at rest. Preferences and the site patterns needed for automatic fill remain outside that list. A derived key is held in browser session storage while unlocked. Pending camera and image scans may contain a setup secret and are kept in session storage until the account is saved or cancelled, or for up to ten minutes, subject to browser alarm scheduling.

Copy sends a code to the system clipboard. Fill sends a code to the chosen page. A site with automatic fill enabled can receive codes while the vault is unlocked. JSON and PNG exports are local files. Plaintext exports and QR images contain reusable secret keys.

Erase all data clears AuthVault's local and session storage, dynamic scripts, optional site grants and alarms. Downloaded files, external clipboard histories, OS backups and administrator policies are outside its control.
