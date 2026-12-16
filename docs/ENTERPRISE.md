# Managed deployments

Chromium reads [managed_schema.json](../extension/managed_schema.json) through managed extension storage. Deploy policies against the installed extension ID. Verify a test profile before rollout.

```json
{
  "autofillMode": "clickOnly",
  "autoLockMinutes": 5,
  "allowExport": false,
  "requireMasterPassword": true,
  "updateChannel": "disabled"
}
```

With this configuration, users can explicitly fill a code after confirmation. Automatic fill, JSON and QR export, and update checks are disabled. The timeout selector is replaced by the managed value. New writes require encryption, and users cannot remove the master password. Existing plaintext vaults need a user-chosen password to become encrypted.

Export policy controls the built-in export actions. It cannot prevent copying individual secrets from an unlocked editor. For other values see the [policy table](../README.md#admin-policies).
