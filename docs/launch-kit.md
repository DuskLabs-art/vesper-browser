# Vesper 0.4.0 launch and tester kit

## Short announcement

Vesper 0.4.0 is out: a local-first Windows browser with separate profiles, browser-data import, extension support, passkey prompts, and a guided tour. The HUGE OVERHAUL also refreshes the interface and setup flow.

Download and release notes: https://github.com/DuskLabs-art/vesper-browser/releases/tag/v0.4.0

Vesper is an early release. The installer is unsigned, extension compatibility varies, and saved passwords are not imported. Feedback and reproducible bug reports are welcome: https://github.com/DuskLabs-art/vesper-browser/issues

## Longer community post

**I built Vesper, a local-first browser for Windows, and just shipped version 0.4.0.**

This release is a large overhaul of the interface and first-run setup. Vesper includes independent profiles, bookmarks and history, browser-data import, downloads, compatible Chromium extensions, site permission controls, passkey prompts, and a guided product tour.

The project is early and I’m looking for people to try normal browsing and tell me where it feels rough or breaks. The standard installer and portable build are on GitHub Releases:

https://github.com/DuskLabs-art/vesper-browser/releases/tag/v0.4.0

Known limits: the Windows installer is unsigned; extension support depends on Electron's supported Chromium APIs; saved passwords are not imported; passkeys use the device authenticator; Vesper currently has no cloud sync. Please don't attach browser profile folders or other private browsing data to reports.

Issues and feedback: https://github.com/DuskLabs-art/vesper-browser/issues

Please follow each community's self-promotion rules before posting this announcement.

## Tester invitation

Would you be willing to try Vesper 0.4.0 on Windows and send me a few notes? I’m especially looking for first-run setup feedback and problems with everyday browsing. You can test without importing any personal browser data.

Download: https://github.com/DuskLabs-art/vesper-browser/releases/tag/v0.4.0

If you do test imports, use a disposable browser profile or bookmarks export. Please don't send passwords, cookies, or a browser profile folder.

## 15-minute test pass

- Install Vesper, launch it, and complete setup; note any unclear or unresponsive screen.
- Open a few familiar websites, sign in, navigate back and forward, and close/reopen a tab.
- Create a second profile and check that its bookmarks and site data are separate.
- Add and revisit a bookmark; search a recent history entry; download a harmless test file.
- If available, import bookmarks and recent history from a non-sensitive test profile.
- Try a commonly used extension and note any incompatibility or permission confusion.
- Visit a site that offers passkeys and note whether the save/use prompt behaves as expected with your OS authenticator.
- Clear one site's data and confirm the expected site session is removed.
- Report Vesper version, Windows version, steps to reproduce, and what you expected versus what happened. Do not include passwords, cookies, private URLs, or browser profile files.

## Suggested demo clip

Record a short 30–45 second desktop capture: open the new-tab page, show the search/address field, open Quick tour, switch profiles, show one privacy control, then end on the release page. Keep personal tabs, notifications, email addresses, and imported browsing history out of frame. Add captions for the feature names and link the release page in the post.
