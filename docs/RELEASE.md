# Release and versioning

Stypeless uses **Semantic Versioning** and git tags of the form `vX.Y.Z`.

## Why `0.2.0`

Published git tags are `v0.1.0`, `v0.1.1`, and `v0.1.2`. Workspace `package.json` files and installer names incorrectly used `1.1.0`, which produced assets such as `Stypeless-1.1.0-arm64.dmg` for tag `v0.1.1`.

The next clean version on the existing `0.1.x` line is **`0.2.0`**:

- it stays below `1.0.0` until the public API / installer contract is declared stable
- it is a minor bump because this release changes packaging, signing, and local ASR behavior
- every workspace, Helm `appVersion`, and installer filename now uses `0.2.0` / `Stypeless-0.2.0-*`

Do **not** jump to `1.2.0`. That would invent a `1.x` history the tags never had.

## Branching and pull requests

1. Branch from the latest `main`.
2. Keep `CHANGELOG.md` `[Unreleased]` or the target version section current for user-facing changes.
3. Open a PR against `main`. CI runs version check, lint, unit/integration tests, typecheck, build, bench harness, and a desktop smoke pack.
4. Merge only after CI is green.
5. Tag the merge commit on `main` to publish desktop installers.

## Version alignment

These must be identical:

| Surface | Example for the next release |
| --- | --- |
| root `package.json` | `0.2.0` |
| `packages/core/package.json` | `0.2.0` |
| `apps/web/package.json` | `0.2.0` |
| `apps/desktop/package.json` | `0.2.0` |
| Helm `appVersion` / image tag | `0.2.0` |
| git tag | `v0.2.0` |
| macOS / Windows artifacts | `Stypeless-0.2.0-arm64.dmg`, `Stypeless-Setup-0.2.0-x64.exe`, … |

Check locally:

```bash
npm run version:check
node scripts/check-version.mjs --tag v0.2.0
```

CI runs the same check on every PR. The release workflow refuses to build if the pushed tag does not match `package.json` and `apps/desktop/package.json`.

## Cutting a release

1. Set every version surface to the new `X.Y.Z`.
2. Move changelog notes into `## [X.Y.Z] - YYYY-MM-DD`.
3. Merge to `main`.
4. Tag and push:

```bash
git checkout main
git pull origin main
git tag vX.Y.Z
git push origin vX.Y.Z
```

5. `.github/workflows/release-desktop.yml` builds macOS arm64, macOS x64, and Windows installers, writes `SHA256SUMS.txt`, and attaches them to the GitHub Release.

`workflow_dispatch` can rebuild installers without publishing a tag.

## Apple Developer ID signing and notarization

Tagged public releases (`vX.Y.Z`) **fail** unless Developer ID and notarization secrets are present. `workflow_dispatch` and local builds without those secrets still produce a **fully ad-hoc sealed** `.app` (`codesign --sign -` after pack) so `codesign --verify --deep --strict` succeeds. Ad-hoc builds are for internal testing only; Gatekeeper on a clean Mac still requires Developer ID + notarization for a normal double-click install.

Hardened Runtime (`--options runtime`) is enabled only for Developer ID signatures, which carry a Team ID. Ad-hoc signatures have `TeamIdentifier=not set`. If Hardened Runtime is applied anyway, macOS Library Validation rejects `Electron Framework.framework` at launch (`mapping process and mapped file (non-platform) have different Team IDs`). Ad-hoc sealing therefore omits `--options runtime` while still writing `Contents/_CodeSignature/CodeResources`, binding `Info.plist`, and setting `Identifier=app.stypeless.desktop`.

Notarization uses `@electron/notarize` / `notarytool`. electron-builder's built-in `mac.notarize` is disabled to avoid a duplicate submission. `afterSign` notarizes and staples the `.app`. After the DMG is created, `afterAllArtifactBuild` notarizes and staples the `.dmg` as well so Gatekeeper and `stapler validate` succeed on the downloaded disk image.

Configure these GitHub Actions secrets for a notarized release:

### Certificate

| Secret | Purpose |
| --- | --- |
| `CSC_LINK` | Base64-encoded Developer ID Application `.p12` |
| `CSC_KEY_PASSWORD` | Password for that `.p12` |

Create the base64 payload with:

```bash
base64 -i DeveloperIDApplication.p12 | pbcopy
```

### Notarization (Apple ID path)

| Secret | Purpose |
| --- | --- |
| `APPLE_ID` | Apple ID email |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password |
| `APPLE_TEAM_ID` | 10-character Team ID |

### Notarization (App Store Connect API key path)

| Secret | Purpose |
| --- | --- |
| `APPLE_API_KEY` | Path to the `.p8` file, **or** the key file contents. If the secret is key content rather than a path, the notarize hook writes it to a temporary `.p8` file and passes that path to `notarytool`. |
| `APPLE_API_KEY_ID` | Key ID |
| `APPLE_API_ISSUER` | Issuer UUID |

When `CSC_LINK` is present, electron-builder signs the app and nested helpers/frameworks with Hardened Runtime (`hardenedRuntime: true`, `--options runtime`) and `entitlements.mac.plist` (microphone / audio-input, Apple Events, JIT). macOS pack/dist also compiles `stypeless-mac-helper` with `swiftc` and copies it to `Contents/Resources/native/`. `dmg.sign` stays enabled, `afterSign` submits the `.app` with `notarytool` via `@electron/notarize` and staples the ticket, and `afterAllArtifactBuild` repeats that submission for each `.dmg`.

Release jobs verify:

```bash
codesign --verify --deep --strict --verbose=2 Stypeless.app
codesign -dv --verbose=4 Stypeless.app
spctl --assess --type execute -vv Stypeless.app   # Developer ID builds
```

## Local unsigned / ad-hoc builds

```bash
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist -w @stypeless/desktop -- --mac dmg --arm64 --publish never
codesign --verify --deep --strict --verbose=2 apps/desktop/release/mac-arm64/Stypeless.app
bash apps/desktop/scripts/verify-mac-signature.sh apps/desktop/release/mac-arm64/Stypeless.app
```

The `afterPack` hook re-signs the finished bundle so the signature is no longer the stock Electron linker signature. Without `CSC_LINK` / `CSC_NAME`, `scripts/run-electron-builder.js` also sets `mac.hardenedRuntime=false` so electron-builder cannot re-apply Hardened Runtime on an ad-hoc identity. `verify-mac-signature.sh` fails if an ad-hoc bundle still has `flags=runtime` without `com.apple.security.cs.disable-library-validation`, and on macOS it launches `ELECTRON_RUN_AS_NODE=1 …/Stypeless -e "console.log('ok')"` to catch dyld Team ID mismatches.

## Checksums

Each GitHub Release includes `SHA256SUMS.txt`. Verify a download with:

```bash
shasum -a 256 Stypeless-0.2.0-arm64.dmg
grep Stypeless-0.2.0-arm64.dmg SHA256SUMS.txt
```
