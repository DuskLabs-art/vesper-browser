# Vesper Windows release verification

Vesper's GitHub installer is currently unsigned. A checksum verifies that a
download matches the checksum published alongside it. It does not establish
publisher identity or protect against a compromised release account. Windows
may display SmartScreen warnings. Do not ask users to disable Windows security.

## Build and check locally

Use Node.js 22.12 or later.

```powershell
npm ci
npm audit --audit-level=high
npm run verify
npm run dist:win
.\scripts\scan-windows-release.ps1
node scripts/prepare-release.mjs release release-public
```

The last command copies only the version in package.json into a new, empty
directory and creates SHA256SUMS.txt. Use a different empty output directory
for a subsequent run. The generated latest.yml and blockmap are needed for
the existing updater channel.

## GitHub workflow

Verify runs tests, type checks, build checks and a dependency audit on pushes
to main and pull requests. The Windows release workflow builds on a version
tag such as v0.5.7, which must match package.json. It creates a draft release
and uploads the selected files and checksums. Review the draft before
publishing. A manual run on a branch produces a short-lived review artifact.
Existing releases are not overwritten.

The Windows workflow scans the installer and portable executable using
Microsoft Defender before preparing the draft. The scan requires Defender's
PowerShell cmdlets and fails if they are unavailable or a new detection is
reported. A clean scan cannot guarantee an executable is malware-free.

Public repositories can use GitHub build provenance attestations. The release
workflow creates them only when the repository is public. Private repositories
on free plans skip attestations. Standard hosted runners are free for public
repositories, while private repositories have usage allowances and possible
overage charges. The new verification and Windows release jobs skip private
repositories to avoid paid runner usage. No paid signing service is configured.

## Verify a download

Download the installer and SHA256SUMS.txt from the same official release.
In PowerShell, calculate the installer hash and compare it with the matching
line in SHA256SUMS.txt.

```powershell
Get-FileHash .\Vesper-Setup-0.5.7.exe -Algorithm SHA256
```

For a public release with a provenance attestation, GitHub CLI can verify
the artifact's origin as well.

```powershell
gh attestation verify .\Vesper-Setup-0.5.7.exe --repo DuskLabs-art/vesper-browser
```

Attestations and checksums do not replace Windows code signing. The Microsoft
Store MSIX route can provide Microsoft-managed package signing, subject to
Store enrollment and certification requirements.
