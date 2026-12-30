# Vesper Rust Preview

The preview uses Tauri and Rust for the desktop shell, with the existing React interface. Website content is rendered by the platform webview.

## Run locally

Install Node.js 22.12 or newer and the Rust toolchain. On Windows, Tauri also requires the Microsoft C++ build tools and WebView2 Runtime.

From the project directory run

```powershell
npm install
npm run tauri:dev
```

To create an installer, run

```powershell
npm run tauri:build
```

For a local debug executable without an installer, run

```powershell
npm run tauri:build -- --debug --no-bundle
```

On Windows the debug executable is at `src-tauri/target/debug/vesper-rust-preview.exe`.

## Preview scope

The preview connects the existing setup and appearance interface to a native window. It supports opening web tabs, basic navigation, and the window controls. The Electron build remains available through `npm run electron:dev`.

The Windows preview includes find, zoom, download progress, pause, resume, and cancel through WebView2. The macOS integration currently reports download start and completion only. Separate profile browsing sessions, extensions, and some page tools still require additional integration. Use the existing Electron build for those workflows. Platform webview behavior can differ between Windows and macOS.
