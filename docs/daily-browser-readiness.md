# Daily browsing readiness

## Available in Vesper

- Session restoration and recently closed tabs with Ctrl+Shift+T
- Deferred loading of restored background web tabs
- Tab search with Ctrl+Shift+A or the sidebar search button
- Workspace switching and creation from the sidebar menu
- Pin, duplicate, close and reorder tabs using the sidebar
- Drag bookmarks to reorder them on the Bookmarks page
- Find in page, split view, keyboard shortcuts and per-site zoom
- Picture-in-picture from the toolbar on pages with compatible video
- Download progress, quick links, history and appearance settings

## Local verification

The production renderer and desktop TypeScript compile. The workflow tests cover tab organization, bookmark ordering, history deduplication and download progress. Existing unit tests cover navigation and import parsing.

## Before relying on a release daily

Use a separate preview profile for hands-on checks. Verify sign-in and playback on the sites you use, check interrupted downloads and resume behavior, and restart with several workspaces open. Try a long browsing session and compare memory use with your usual browser. Picture-in-picture depends on the site's video support.

The Windows installer produced locally is unsigned. Installer delivery and automatic updates still need verification against the intended release channel. The local build does not establish website compatibility or crash recovery under real workloads.
