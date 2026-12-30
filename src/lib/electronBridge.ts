import type { DownloadItem } from '../types/browser';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface ElectronWindowAPI {
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
}

export interface ElectronShellAPI {
  openPath: (path: string) => Promise<void>;
  showItem: (path: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
}

export interface ElectronDialogAPI {
  selectFolder: () => Promise<string | null>;
}

export interface ElectronDownloadsAPI {
  cancel: (id: string) => Promise<void>;
  pause: (id: string) => Promise<void>;
  resume: (id: string) => Promise<void>;
  defaultPath: () => Promise<string>;
  setPath: (next: string) => Promise<string>;
  onStarted: (cb: (data: DownloadItem) => void) => () => void;
  onProgress: (cb: (data: Partial<DownloadItem> & { id: string }) => void) => () => void;
  onDone: (cb: (data: Partial<DownloadItem> & { id: string }) => void) => () => void;
}

export interface ElectronUpdatesAPI {
  check: () => Promise<{ state: UpdateStatus['state'] | 'development' }>;
  install: () => Promise<void>;
  onStatus: (cb: (data: UpdateStatus) => void) => () => void;
}

export type SitePermission = 'notifications' | 'geolocation' | 'camera' | 'microphone' | 'clipboard-sanitized-write';
export type SitePermissionRequest = { id: string; origin: string; permissions: SitePermission[] };
export type SitePermissionRules = Record<string, SitePermission[]>;

export interface ElectronPermissionsAPI {
  list: () => Promise<SitePermissionRules>;
  set: (origin: string, permission: SitePermission, allowed: boolean) => Promise<SitePermissionRules>;
  onRequest: (callback: (request: SitePermissionRequest) => void) => () => void;
  respond: (id: string, allow: boolean, remember: boolean) => void;
}

export interface ElectronBackupsAPI {
  encrypt: (passphrase: string, data: unknown, profileIds: string[]) => Promise<unknown>;
  restore: (passphrase: string, envelope: unknown) => Promise<{ data: unknown; restoredCookies: number; restoredPasswords: number }>;
}

export interface SavedPasswordSummary { id: string; origin: string; username: string; createdAt: number; lastUsedAt: number }
export interface PasswordManagerState { enabled: boolean; items: SavedPasswordSummary[] }
export interface PasswordPrompt { id: string; kind: 'save' | 'autofill'; origin: string; username?: string; usernames?: string[] }
export interface ShieldStatus { state: 'loading' | 'ready' | 'unavailable'; enabled: boolean; level: string; message: string }
export interface ElectronPasswordsAPI {
  list: () => Promise<PasswordManagerState>;
  setEnabled: (enabled: boolean) => Promise<boolean>;
  remove: (id: string) => Promise<SavedPasswordSummary[]>;
  clear: () => Promise<boolean>;
  onPrompt: (callback: (prompt: PasswordPrompt) => void) => () => void;
  respond: (id: string, choice: number | null) => void;
}

export interface BrowserExtension { id: string; name: string; version: string; path: string; hasPopup: boolean }

export interface UpdateStatus {
  state: 'checking' | 'available' | 'up-to-date' | 'downloading' | 'ready' | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

export interface ImportedBrowserProfile { name: string; bookmarkCount: number; historyCount: number }
export interface ImportedBrowser { id: string; name: string; available: boolean; profiles: ImportedBrowserProfile[] }
export interface ImportedBookmark { title: string; url: string; folder: string }

export interface ElectronAPI {
  setup?: { requestedAfterInstall: boolean; version?: string; freshInstallId?: string };
  browser: { setAsDefault: () => Promise<{ registered: boolean; settingsOpened: boolean }> };
  shortcuts: {
    configure: (bindings: string[]) => void;
    onPressed: (callback: (input: { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }) => void) => () => void;
  };
  profiles: { activate: (profileId: string) => Promise<{ activeProfileId: string; extensions: BrowserExtension[] }> };
  extensions: {
    list: () => Promise<BrowserExtension[]>;
    chooseFolder: () => Promise<string | null>;
    install: (folderPath: string) => Promise<{ canceled: boolean; extensions: BrowserExtension[] }>;
    installStore: (extensionId: string) => Promise<{ canceled: boolean; extensions: BrowserExtension[] }>;
    remove: (extensionId: string) => Promise<BrowserExtension[]>;
    openPopup: (extensionId: string) => Promise<boolean>;
  };
  importer: { listBrowsers: () => Promise<ImportedBrowser[]>; scanBrowser: (browserId: string) => Promise<ImportedBrowser>; importBookmarks: (browserId: string, profileName: string) => Promise<ImportedBookmark[]>; importHistory: (browserId: string, profileName: string) => Promise<{ url: string; title: string; visitedAt: number }[]>; importBookmarksHtml: () => Promise<ImportedBookmark[]> };
  window: ElectronWindowAPI;
  shell: ElectronShellAPI;
  dialog: ElectronDialogAPI;
  downloads: ElectronDownloadsAPI;
  updates: ElectronUpdatesAPI;
  permissions: ElectronPermissionsAPI;
  backups: ElectronBackupsAPI;
  passwords: ElectronPasswordsAPI;
  shield: { status: () => Promise<ShieldStatus>; refresh: () => Promise<ShieldStatus>; onStatus: (callback: (status: ShieldStatus) => void) => () => void };
  onNewTab: (cb: (url: string) => void) => () => void;
  onShieldBlocked: (cb: (count: number) => void) => () => void;
  setShield: (enabled: boolean, level: string) => Promise<void>;
  clearSiteData: () => Promise<boolean>;
  platform: string;
  isElectron: true;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export async function listImportBrowsers(): Promise<ImportedBrowser[]> { return isElectron() ? window.electronAPI!.importer.listBrowsers() : []; }
export async function setVesperAsDefaultBrowser(): Promise<{ registered: boolean; settingsOpened: boolean }> {
  return isElectron() ? window.electronAPI!.browser.setAsDefault() : { registered: false, settingsOpened: false };
}
export async function scanImportBrowser(browserId: string): Promise<ImportedBrowser | null> { return isElectron() ? window.electronAPI!.importer.scanBrowser(browserId) : null; }
export async function importBrowserBookmarks(browserId: string, profileName: string): Promise<ImportedBookmark[]> { return isElectron() ? window.electronAPI!.importer.importBookmarks(browserId, profileName) : []; }
export async function importBrowserHistory(browserId: string, profileName: string): Promise<{ url: string; title: string; visitedAt: number }[]> { return isElectron() ? window.electronAPI!.importer.importHistory(browserId, profileName) : []; }
export async function importBookmarksHtml(): Promise<ImportedBookmark[]> { return isElectron() ? window.electronAPI!.importer.importBookmarksHtml() : []; }

export async function clearNativeSiteData(): Promise<boolean> {
  return isElectron() ? window.electronAPI!.clearSiteData() : false;
}

export async function checkForUpdates(): Promise<{ state: UpdateStatus['state'] | 'development' }> {
  return isElectron() ? window.electronAPI!.updates.check() : { state: 'development' };
}

export async function installDownloadedUpdate(): Promise<void> {
  if (isElectron()) await window.electronAPI!.updates.install();
}

export function subscribeUpdates(cb: (status: UpdateStatus) => void): () => void {
  return isElectron() ? window.electronAPI!.updates.onStatus(cb) : () => {};
}

export async function listSitePermissions(): Promise<SitePermissionRules> {
  return isElectron() ? window.electronAPI!.permissions.list() : {};
}

export async function getSavedPasswords(): Promise<PasswordManagerState> {
  return isElectron() ? window.electronAPI!.passwords.list() : { enabled: false, items: [] };
}

export async function setPasswordManagerEnabled(enabled: boolean): Promise<boolean> {
  return isElectron() ? window.electronAPI!.passwords.setEnabled(enabled) : false;
}

export async function removeSavedPassword(id: string): Promise<SavedPasswordSummary[]> {
  return isElectron() ? window.electronAPI!.passwords.remove(id) : [];
}

export async function clearSavedPasswords(): Promise<boolean> {
  return isElectron() ? window.electronAPI!.passwords.clear() : false;
}

export async function activateBrowserProfile(profileId: string) {
  return isElectron() ? window.electronAPI!.profiles.activate(profileId) : { activeProfileId: profileId, extensions: [] as BrowserExtension[] };
}

export async function listBrowserExtensions(): Promise<BrowserExtension[]> {
  return isElectron() ? window.electronAPI!.extensions.list() : [];
}

export async function chooseExtensionFolder(): Promise<string | null> {
  return isElectron() ? window.electronAPI!.extensions.chooseFolder() : null;
}

export async function installBrowserExtension(folderPath: string): Promise<{ canceled: boolean; extensions: BrowserExtension[] }> {
  return isElectron() ? window.electronAPI!.extensions.install(folderPath) : { canceled: true, extensions: [] };
}

export async function installBrowserStoreExtension(extensionId: string): Promise<{ canceled: boolean; extensions: BrowserExtension[] }> {
  return isElectron() ? window.electronAPI!.extensions.installStore(extensionId) : { canceled: true, extensions: [] };
}

export async function removeBrowserExtension(extensionId: string): Promise<BrowserExtension[]> {
  return isElectron() ? window.electronAPI!.extensions.remove(extensionId) : [];
}

export async function openBrowserExtension(extensionId: string): Promise<boolean> {
  return isElectron() ? window.electronAPI!.extensions.openPopup(extensionId) : false;
}

export async function setSitePermission(origin: string, permission: SitePermission, allowed: boolean): Promise<SitePermissionRules> {
  return isElectron() ? window.electronAPI!.permissions.set(origin, permission, allowed) : {};
}

export function isElectron(): boolean {
  return typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
}

export function getPlatform(): string {
  if (isElectron()) return window.electronAPI!.platform;
  return navigator.platform.toLowerCase().includes('mac') ? 'darwin'
    : navigator.platform.toLowerCase().includes('win') ? 'win32'
    : 'linux';
}

export async function minimizeWindow(): Promise<void> {
  if (isTauri()) return invoke('minimize_window');
  if (!isElectron()) return;
  return window.electronAPI!.window.minimize();
}

export async function toggleMaximizeWindow(): Promise<boolean> {
  if (isTauri()) return invoke('toggle_maximize_window');
  if (!isElectron()) return false;
  return window.electronAPI!.window.toggleMaximize();
}

export async function closeWindow(): Promise<void> {
  if (isTauri()) return invoke('close_window');
  if (!isElectron()) return;
  return window.electronAPI!.window.close();
}

export async function isWindowMaximized(): Promise<boolean> {
  if (isTauri()) return invoke('is_window_maximized');
  if (!isElectron()) return false;
  return window.electronAPI!.window.isMaximized();
}

export async function openInFileExplorer(path: string): Promise<void> {
  if (isTauri() && path) return invoke('open_in_file_explorer', { path });
  if (!isElectron() || !path) return;
  return window.electronAPI!.shell.showItem(path);
}

export async function selectDownloadPath(): Promise<string | null> {
  if (!isElectron()) return null;
  return window.electronAPI!.dialog.selectFolder();
}

export async function cancelDownload(id: string): Promise<void> {
  if (isTauri()) return invoke('native_download_control', { id, action: 'cancel' });
  if (!isElectron()) return;
  return window.electronAPI!.downloads.cancel(id);
}

export async function pauseNativeDownload(id: string): Promise<void> {
  if (isTauri()) return invoke('native_download_control', { id, action: 'pause' });
  if (!isElectron()) return;
  return window.electronAPI!.downloads.pause(id);
}

export async function resumeNativeDownload(id: string): Promise<void> {
  if (isTauri()) return invoke('native_download_control', { id, action: 'resume' });
  if (!isElectron()) return;
  return window.electronAPI!.downloads.resume(id);
}

export function subscribeDownloads(handlers: {
  onStarted?: (item: DownloadItem) => void;
  onProgress?: (item: Partial<DownloadItem> & { id: string }) => void;
  onDone?: (item: Partial<DownloadItem> & { id: string }) => void;
}): () => void {
  if (isTauri()) {
    let disposed = false;
    const unsubs: Array<() => void> = [];
    const subscribe = (event: string, callback?: (item: DownloadItem) => void) => {
      if (!callback) return;
      void listen<DownloadItem>(event, ({ payload }) => callback(payload))
        .then(unsub => { if (disposed) unsub(); else unsubs.push(unsub); })
        .catch(console.error);
    };
    subscribe('native-download-started', handlers.onStarted);
    subscribe('native-download-progress', handlers.onProgress);
    subscribe('native-download-done', handlers.onDone);
    return () => { disposed = true; unsubs.forEach(unsub => unsub()); };
  }
  if (!isElectron()) return () => {};
  const unsubs = [
    handlers.onStarted ? window.electronAPI!.downloads.onStarted(handlers.onStarted) : () => {},
    handlers.onProgress ? window.electronAPI!.downloads.onProgress(handlers.onProgress) : () => {},
    handlers.onDone ? window.electronAPI!.downloads.onDone(handlers.onDone) : () => {},
  ];
  return () => unsubs.forEach((fn) => fn());
}

export function subscribeNewTab(cb: (url: string) => void): () => void {
  if (!isElectron()) return () => {};
  return window.electronAPI!.onNewTab(cb);
}

export function subscribeShieldBlocked(cb: (count: number) => void): () => void {
  if (!isElectron()) return () => {};
  return window.electronAPI!.onShieldBlocked(cb);
}

export async function getShieldStatus(): Promise<ShieldStatus | null> {
  return isElectron() ? window.electronAPI!.shield.status() : null;
}

export async function refreshShieldFilters(): Promise<ShieldStatus | null> {
  return isElectron() ? window.electronAPI!.shield.refresh() : null;
}

export function subscribeShieldStatus(callback: (status: ShieldStatus) => void): () => void {
  return isElectron() ? window.electronAPI!.shield.onStatus(callback) : () => {};
}

export async function syncNativeShield(enabled: boolean, level: string): Promise<void> {
  if (!isElectron()) return;
  return window.electronAPI!.setShield(enabled, level);
}

export async function getDefaultDownloadPath(): Promise<string> {
  if (isTauri()) return invoke('default_download_directory');
  if (!isElectron()) return '';
  return window.electronAPI!.downloads.defaultPath();
}
