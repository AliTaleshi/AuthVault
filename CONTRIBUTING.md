# Contributing

Use Node.js 24, npm, Bash, zip, unzip and shasum. Run the [development checks](README.md#development) before opening a pull request. Include regression tests and keep extension code offline except for user-initiated update requests. Use only synthetic credentials in tests, screenshots and issues.

The version in extension/manifest.json must match package.json and the lockfile. The vendored QR encoder must match the pinned npm package. Review changes to third-party source and preserve license notices. Keep browser permissions as narrow as the feature allows.
