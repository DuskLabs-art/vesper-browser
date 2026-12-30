# Changelog

## 0.5.7 — Windows release

- Refined the sidebar, browser frame, appearance settings, and first-run setup.
- Improved tab organization, download handling, guided tours, and browser tools.
- Added password prompts and per-site permission controls.
- Hardened Chrome extension archive extraction and added security tests.
- Added release checksums, automated verification, and Windows Defender scanning.
- Added build provenance for public GitHub releases.

The Windows installer remains unsigned and may trigger SmartScreen warnings.

## 0.4.0 — HUGE OVERHAUL

- Reworked the browser interface with a more spacious new-tab page and refined graphite-violet styling.
- Added independent browser profiles, including profile selection during first-run setup.
- Added extension management and Chrome Web Store listing installs with a permissions confirmation. Extension compatibility depends on Electron's supported API subset.
- Added a passkey prompt before a website's passkey registration request continues to the device authenticator.
- Added an interactive first-run product tour and a Quick tour button in the sidebar.
- Updated Electron to 45 and added coverage for site-data clearing.
- Refined onboarding, downloads, settings, and responsive layouts.
