# Release signing

## macOS

Version 0.2.0 and earlier are unsigned. New Mac releases require a
[Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/)
for distribution outside the Mac App Store. This covers Piano MIDI and its
DMGs. Developer ID Installer is for installer packages (`.pkg`).

### One-time setup on a Mac

Use a trusted checkout of this repository and GitHub CLI authenticated as a
repository administrator. The GitHub Actions environment
[`macos-signing`](https://github.com/madiers/piano-midi/settings/environments)
must allow only the `main` branch and `v*` tags. Protect write access to the
repo and release tags. Anyone who can change the workflow on an allowed ref
can potentially use the signing credentials.

1. Open `scripts/setup-mac-signing.command` in Finder or run it in Terminal.
   Choose **1** to generate a dedicated encrypted key. Save the passphrase.
   The key stays in `~/Library/Application Support/Piano MIDI Signing/`.
   Keep a secure backup of it and the certificate.
2. As the Apple Developer Account Holder, choose **Developer ID Application**
   in [Certificates](https://developer.apple.com/account/resources/certificates/add).
   Upload only `~/Downloads/Piano MIDI.certSigningRequest`, then download
   the resulting `.cer`. Run the helper again and select that certificate.
   If you already have a password-protected Developer ID Application `.p12`
   export including its private key, use option **2** on the first run instead.
3. Create an [app-specific password](https://support.apple.com/en-us/102654)
   for Piano MIDI at [Apple Account](https://account.apple.com/) under
   **Sign-In and Security**. Enter the account email and app-specific password
   in the local Terminal prompts. Keep all passwords and private keys out of
   issues, chat, Git and workflow inputs.
4. The helper checks the certificate, reads its team ID, stores the five
   environment secrets below through GitHub CLI and starts **macos-check**.
   Confirm that [Release](https://github.com/madiers/piano-midi/actions/workflows/release.yml)
   passes before tagging a release. This check submits builds to Apple and
   publishes no installers. GitHub Actions logs are public.

| Environment secret | Value |
|---|---|
| `MAC_CSC_LINK` | Base64 of the encrypted PKCS#12 signing identity |
| `MAC_CSC_KEY_PASSWORD` | Password for the PKCS#12 bundle |
| `APPLE_ID` | Apple Account email used for notarization |
| `APPLE_APP_SPECIFIC_PASSWORD` | Dedicated app-specific password |
| `APPLE_TEAM_ID` | Ten-character team ID from the certificate |

Rerun the helper to replace credentials when the certificate expires or the
app-specific password is revoked. A manual check can be started at any time
with `gh workflow run release.yml --ref main -f platform=macos-check`.

### Releasing

Tag a commit on main with `vX.Y.Z` matching package.json. For example, run
`npm version patch && git push origin main --follow-tags` on a clean main.
The Mac job builds arm64 and x64 installers. It signs the apps with the
hardened runtime, notarizes and staples them, then signs, notarizes and
staples the DMGs. It verifies the Apple team, signatures, stapled tickets,
Gatekeeper assessments and the update ZIPs before uploading. Missing secrets
or failed verification stop Mac publication. Windows and Linux run separately.

Only ZIPs are in `latest-mac.yml` because attaching tickets changes DMG
checksums. Unsigned Mac installs need one manual upgrade. Subsequent signed
builds enable updates via `PIANO_MIDI_MAC_SIGNED=1` at build time.

If a Mac job fails, correct the credentials or Apple service issue, then run
`gh workflow run release.yml --ref main -f platform=macos-latest -f release_tag=vX.Y.Z`
with the actual release tag. Retry only tags containing the signing workflow.
Ordinary CI builds unsigned installers and checks the update archives without
access to Apple credentials.

## Windows — free, if the project stays open source

[**SignPath Foundation**](https://signpath.org/) gives qualifying open-source
projects free OV code signing, with the key held in their HSM and a CI-integrated
pipeline. No USB token, no annual fee.

Requirements: public repository, recognised OSS licence. This repo is MIT and
public, so it should qualify.

**One caveat worth knowing before you apply:** the certificate is issued to
*SignPath Foundation*, so that — not your name — is the publisher users see, and
that is the string that would go in electron-builder's `publisherName`.

Paid alternatives, if you would rather be the named publisher:

- **Azure Artifact Signing** (formerly Trusted Signing) — about $10/month,
  cheapest real option, and electron-builder supports it via `azureSignOptions`.
- **OV certificate** from a CA — roughly $100–400/year. Note that certificate
  lifetimes dropped to 460 days on 2026-03-01 (CA/Browser Forum ballot CSC-31),
  so renewals come round faster than they used to.

Once you have one, add `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` as secrets. The
workflow picks them up with no other change.

> Windows auto-update already works unsigned, because electron-updater skips the
> Authenticode check when no `publisherName` is set. That is current behaviour
> rather than a guarantee — if it ever fails closed, signing becomes mandatory.
