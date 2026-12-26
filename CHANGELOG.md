# Changelog

## Unreleased

- Kept a scanned QR code until the account is saved or cancelled, so closing the popup early no longer loses it.
- Kept the scan tab open and made its message say that the account still has to be saved.

## v1.4.0

- Fixed the v1.3.0 popup startup failure and included UI tests in the default suite.
- Added local QR transfer and PNG export for individual accounts, encrypted backup and restore, and confirmed click-to-fill.
- Enforced inactivity locking in the popup and worker, serialized session changes, cleared pending scans on reset, and applied managed policy restrictions.
- Changed automatic fill to exact HTTPS hosts in the top-level page. Re-save site settings to grant access again after upgrading.
- Validated imports before saving and kept unsaved accounts out of the list.
- Added a Firefox package, a Safari conversion script, checksums and automated build checks.
