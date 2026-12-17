# Vesper Browser

Vesper is a local-first Electron browser for Windows with separate browser profiles, an animated first-run setup, a guided product tour, Chromium extension installs, passkey prompts, browser-data import, and privacy controls.

## Install

The Windows artifacts for the current release are created locally in `release/`:

- `Vesper-Setup-0.4.0.exe` — standard one-click Windows installer.
- `Vesper 0.4.0.exe` — portable build; run it without installing.

The installer is currently unsigned. Windows may show a reputation warning until the project has a code-signing certificate.

## What works today

- Browse ordinary HTTP(S) websites in isolated Electron webviews.
- Website sign-in and persistent cookies in Vesper's local browser session.
- Separate profiles with independent site data, bookmarks, history, downloads, and tabs.
- Tabs, tab restore, split view, workspaces, tab reopen, tab mute, and keyboard shortcuts.
- Search with Google, DuckDuckGo, or Brave.
- Bookmarks, bookmark folders, searchable history, and downloads.
- Import bookmarks and recent history from Chrome, Arc, Brave, Edge, or exported bookmarks HTML.
- Load compatible Chromium extensions from a Chrome Web Store listing or an unpacked extension folder. Electron supports only a subset of Chrome extension APIs, so compatibility varies.
- Passkey creation prompts before handing a site's WebAuthn request to Chromium and the device authenticator. Passkeys are not stored by Vesper.
- A first-run tour with an always-available Quick tour button in the sidebar.
- EasyList/uBlock-compatible ad and tracker filtering through Ghostery's maintained Electron blocker, with a local filter-engine cache.
- Per-site notification, location, camera/microphone, and clipboard permissions. Everything starts blocked.
- GitHub Releases update channel for installed Windows builds, plus a manual update check in Settings.
- Local-only browser state; Vesper's own UI does not load remote fonts, analytics, or telemetry.

## Important privacy scope

Vesper uses a maintained EasyList/uBlock-compatible blocker for ads and trackers, cached locally after its first successful update. Extension compatibility varies because Vesper uses Electron's extension APIs rather than the complete Chrome extension runtime. Website logins stay in each local browser profile; passwords from other browsers are deliberately not imported. Passkeys are managed by websites and the operating-system authenticator, not by Vesper.

## Development

Prerequisite: Node.js 22.12 or newer (required by Electron 45).

```bash
npm install
npm run electron:dev
```

For a production-mode local run:

```bash
npm run electron:start
```

## Verification and releases

```bash
# Type-check, build renderer/main process, and confirm release assets exist
npm run verify

# Build NSIS installer and portable Windows executable
npm run dist:win
```

`dist:win` regenerates the Windows `.ico` file from the versioned Vesper planet asset before packaging, so the installer and executable use Vesper branding.

The GitHub Releases channel is configured for `DuskLabs-art/vesper-browser`. Installed builds check stable releases after launch.

## Keyboard shortcuts

- `Ctrl+L` — focus the address bar
- `Ctrl+T` — new tab
- `Ctrl+W` — close tab
- `Ctrl+Tab` / `Ctrl+Shift+Tab` — move between tabs
- `Ctrl+\` — toggle split view
- `Ctrl+,` — settings
- `Ctrl+J` — downloads
- `Ctrl+F` — find in page
- `Escape` — close overlays

## Project structure

```text
electron/       Electron main process and safe preload bridge
public/         Static branding assets
scripts/        Release-asset checks and icon generation
src/            React browser UI, state, and internal pages
release/        Generated installer and portable builds (not source controlled)
```

## Remaining work

- Obtain a Windows code-signing certificate.
- Expand live-site integration tests for sign-in, extensions, and passkeys.
- Add cloud sync only after its privacy and encryption design is complete.

## License

MIT. See [LICENSE](LICENSE).
