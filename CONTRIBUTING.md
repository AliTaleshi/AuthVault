# Contributing

Run the [development checks](#development) before opening a pull request. Include regression tests and keep extension code offline except for user-initiated update requests. Use only synthetic credentials in tests, screenshots and issues.

The version in extension/manifest.json must match package.json and the lockfile. The vendored QR encoder must match the pinned npm package. Review changes to third-party source and preserve license notices. Keep browser permissions as narrow as the feature allows.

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

For a release, update the version in extension/manifest.json and synchronize package.json and package-lock.json. Verify both archives, tag the tested commit and attach the archives and SHA256SUMS to the GitHub release.

## Third-party licenses

The bundled [jsQR decoder](extension/lib/jsQR.LICENSE) is Apache-2.0 licensed. The [QR encoder](extension/lib/qrcode.LICENSE) is MIT licensed.
