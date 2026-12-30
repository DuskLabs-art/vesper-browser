import {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  dialog,
  session,
  Menu,
  clipboard,
  safeStorage,
} from 'electron';
import { autoUpdater } from 'electron-updater';
import { ElectronBlocker } from '@ghostery/adblocker-electron';
import fetch from 'cross-fetch';
import { extractExtensionArchive } from './safeArchive';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { spawn } from 'child_process';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scryptSync } from 'crypto';
import { clearSessionSiteData } from './siteData';
import type { DownloadItem, WebContents } from 'electron';

// The Windows installer requests setup on the next launch without removing
// the user's existing browser profile.
let setupAfterInstall = false;
let freshInstallId = '';
if (process.platform === 'win32') {
  const marker = path.join(app.getPath('appData'), 'Vesper Setup', 'open-on-launch');
  try {
    if (fs.existsSync(marker)) {
      fs.unlinkSync(marker);
      setupAfterInstall = true;
    }
    const freshMarker = path.join(app.getPath('appData'), 'Vesper Setup', 'fresh-install');
    if (fs.existsSync(freshMarker)) {
      fs.unlinkSync(freshMarker);
      freshInstallId = randomUUID();
    }
  } catch {
    // A missing or inaccessible marker must not prevent startup.
  }
}

// Keep the macOS edition in its own local profile. The first launch starts
// setup, while later launches retain the choices made during setup.
if (process.platform === 'darwin') {
  const macProfilePath = path.join(app.getPath('appData'), 'Vesper macOS');
  fs.mkdirSync(macProfilePath, { recursive: true });
  app.setPath('userData', macProfilePath);
}

let mainWindow: BrowserWindow | null = null;
let browserShortcutBindings = new Set<string>();
ipcMain.on('browser:shortcut-bindings', (event, bindings: unknown) => {
  if (event.sender !== mainWindow?.webContents || !Array.isArray(bindings)) return;
  browserShortcutBindings = new Set(bindings.filter((value): value is string =>
    typeof value === 'string' && value.length <= 60).slice(0, 100));
});
const downloadItems = new Map<string, DownloadItem>();
let downloadPath = '';
let shieldEnabled = true;
let shieldLevel: 'Strict' | 'Balanced' | 'Permissive' = 'Strict';
let updatesInitialized = false;
let strictBlocker: ElectronBlocker | null = null;
let balancedBlocker: ElectronBlocker | null = null;
let blockerLoadState: 'loading' | 'ready' | 'unavailable' = 'loading';
let blockerLoadMessage = '';
const activeBlockers = new WeakMap<Electron.Session, ElectronBlocker | null>();
let blockedRequestBatch = 0;
let blockedRequestTimer: NodeJS.Timeout | null = null;
type PermissionName = 'notifications' | 'geolocation' | 'camera' | 'microphone' | 'clipboard-sanitized-write';
type PermissionRules = Record<string, PermissionName[]>;
let permissionRules: PermissionRules = {};
let browserProfileId = 'default';
let passwordManagerEnabled = true;
let pendingExternalUrls: string[] = [];
const pendingGoogleSignInPrompts = new Set<number>();
type PasswordRecord = { id: string; origin: string; username: string; password: string; createdAt: number; lastUsedAt: number };
type PasswordVault = Record<string, PasswordRecord[]>;
const wiredSessions = new WeakSet<Electron.Session>();
const CONTROLLED_PERMISSIONS = new Set<PermissionName>(['notifications', 'geolocation', 'camera', 'microphone', 'clipboard-sanitized-write']);
const pendingPermissionRequests = new Map<string, { respond: (allow: boolean, remember: boolean) => void; timer: NodeJS.Timeout }>();

function chromeUserAgent(): string {
  const chrome = process.versions.chrome || '131.0.0.0';
  const platform =
    process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : process.platform === 'linux'
        ? 'X11; Linux x86_64'
        : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36`;
}

function isNavigableUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch { return false; }
}

function queueExternalUrl(value: unknown) {
  if (typeof value !== 'string' || !isNavigableUrl(value)) return;
  pendingExternalUrls.push(value);
  if (pendingExternalUrls.length > 10) pendingExternalUrls.shift();
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.isLoadingMainFrame() === false) {
    const url = pendingExternalUrls.shift();
    if (url) mainWindow.webContents.send('browser:new-tab', url);
  }
}

async function registerAsDefaultBrowser() {
  if (process.platform === 'win32') {
    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Vesper');
    return { registered: false, settingsOpened: true };
  }
  const httpRegistered = app.setAsDefaultProtocolClient('http');
  const httpsRegistered = app.setAsDefaultProtocolClient('https');
  const registered = httpRegistered && httpsRegistered;
  return { registered, settingsOpened: false };
}

function isRobloxAppLink(value: string): boolean {
  if (value.length > 8192 || /[\u0000-\u001f\u007f]/.test(value)) return false;
  const separator = value.indexOf(':');
  if (separator < 1) return false;
  const scheme = value.slice(0, separator + 1).toLowerCase();
  return scheme === 'roblox:' || scheme === 'roblox-player:';
}

function openRobloxAppLink(value: string) {
  if (!isRobloxAppLink(value)) return;
  void shell.openExternal(value).catch(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    void dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Roblox could not be opened',
      message: 'Vesper sent the link to Windows, but Windows could not open the Roblox app. Install or repair Roblox, then try the server link again.',
      buttons: ['OK'],
      defaultId: 0,
    });
  });
}

function downloadDestination(directory: string, suggestedName: string): string {
  const safeName = path.basename(suggestedName).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'download';
  const extension = path.extname(safeName);
  const stem = extension ? safeName.slice(0, -extension.length) : safeName;
  let destination = path.join(directory, safeName);
  let suffix = 1;
  while (fs.existsSync(destination)) {
    destination = path.join(directory, `${stem} (${suffix++})${extension}`);
  }
  return destination;
}

function isGoogleSignInUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'accounts.google.com';
  } catch { return false; }
}

function chromeCandidates(): string[] {
  if (process.platform === 'win32') {
    return [
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ].filter((value): value is string => Boolean(value));
  }
  if (process.platform === 'darwin') {
    return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(app.getPath('home'), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')];
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium'];
}

async function openChrome(url: string): Promise<void> {
  const executable = chromeCandidates().find(candidate => candidate.includes(path.sep) ? fs.existsSync(candidate) : true);
  if (!executable) throw new Error('Google Chrome is not installed.');
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, [url], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function askToContinueGoogleSignIn(contents: WebContents, url: string) {
  if (pendingGoogleSignInPrompts.has(contents.id)) return;
  pendingGoogleSignInPrompts.add(contents.id);
  try {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Continue Google sign-in in Chrome?',
      message: 'Google blocks sign-in inside Vesper’s embedded page.',
      detail: 'Open this sign-in page in Chrome to continue. Your Google sign-in will finish in Chrome.',
      buttons: ['Open Chrome', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (result.response !== 0) return;
    try {
      await openChrome(url);
    } catch (error) {
      await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Could not open Chrome',
        message: error instanceof Error ? error.message : 'Google Chrome could not be launched.',
        detail: 'Install Chrome or set it as your default browser, then try the sign-in again.',
        buttons: ['OK'],
      });
    }
  } finally {
    pendingGoogleSignInPrompts.delete(contents.id);
  }
}

function handleWebviewNavigation(event: Electron.Event, value: string, contents: WebContents) {
  if (isGoogleSignInUrl(value)) {
    event.preventDefault();
    void askToContinueGoogleSignIn(contents, value);
    return;
  }
  if (isNavigableUrl(value)) return;
  event.preventDefault();
  if (isRobloxAppLink(value)) openRobloxAppLink(value);
}

function profileSession(profileId: string) {
  const id = safeProfileId(profileId);
  return session.fromPartition(id === 'default' ? 'persist:vesper' : `persist:vesper-${id}`);
}

function browseSession() {
  return profileSession(browserProfileId);
}

function safeProfileId(value: unknown): string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : 'default';
}

function profileStatePath() {
  return path.join(app.getPath('userData'), 'active-browser-profile.json');
}

function loadActiveProfile() {
  try {
    browserProfileId = safeProfileId(JSON.parse(fs.readFileSync(profileStatePath(), 'utf8')).activeProfileId);
  } catch { browserProfileId = 'default'; }
}

function saveActiveProfile() {
  fs.writeFileSync(profileStatePath(), JSON.stringify({ activeProfileId: browserProfileId }, null, 2), 'utf8');
}

type StoredExtension = { path: string; id?: string; name?: string; version?: string };
type StoredExtensions = Record<string, StoredExtension[]>;

function extensionsFilePath() {
  return path.join(app.getPath('userData'), 'browser-extensions.json');
}

function readStoredExtensions(): StoredExtensions {
  try {
    const value = JSON.parse(fs.readFileSync(extensionsFilePath(), 'utf8')) as StoredExtensions;
    return Object.fromEntries(Object.entries(value).filter(([, list]) => Array.isArray(list)));
  } catch { return {}; }
}

function writeStoredExtensions(value: StoredExtensions) {
  fs.writeFileSync(extensionsFilePath(), JSON.stringify(value, null, 2), 'utf8');
}

function extensionInfo(extension: Electron.Extension) {
  const manifest = extension.manifest as { action?: { default_popup?: string }; browser_action?: { default_popup?: string } };
  return {
    id: extension.id,
    name: extension.name,
    version: extension.version,
    path: extension.path,
    hasPopup: Boolean(manifest.action?.default_popup || manifest.browser_action?.default_popup),
  };
}

async function restoreExtensionsForProfile(profileId: string, ses: Electron.Session) {
  const saved = readStoredExtensions()[profileId] ?? [];
  const loaded = new Set(ses.extensions.getAllExtensions().map(extension => extension.id));
  const retained: StoredExtension[] = [];
  for (const extension of saved) {
    try {
      const current = extension.id ? ses.extensions.getExtension(extension.id) : null;
      const active = current ?? await ses.extensions.loadExtension(extension.path);
      retained.push({ path: extension.path, id: active.id, name: active.name, version: active.version });
      loaded.add(active.id);
    } catch (error) {
      console.warn(`Could not load browser extension at ${extension.path}:`, error);
    }
  }
  const all = ses.extensions.getAllExtensions().filter(extension => loaded.has(extension.id));
  return all.map(extensionInfo);
}

function rememberExtension(profileId: string, extension: Electron.Extension) {
  const saved = readStoredExtensions();
  const list = saved[profileId] ?? [];
  saved[profileId] = [...list.filter(item => item.id !== extension.id && item.path !== extension.path), { path: extension.path, id: extension.id, name: extension.name, version: extension.version }];
  writeStoredExtensions(saved);
}

async function requestExtensionInstallApproval(name: string, permissions: string[]) {
  if (!mainWindow) return false;
  const detail = permissions.length
    ? `Requested extension permissions: ${permissions.join(', ')}. Extensions can read or change data on websites according to the permissions shown by their manifest.`
    : 'This extension declares no required permissions in its manifest. Its behavior is still controlled by its code.';
  const result = await dialog.showMessageBox(mainWindow, { type: 'warning', title: 'Add extension to Vesper?', message: `Add “${name}” to this browser profile?`, detail, buttons: ['Add extension', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true });
  return result.response === 0;
}

async function installExtensionFolder(folder: string, ses: Electron.Session, profileId: string, approved = false) {
  const manifestPath = path.join(folder, 'manifest.json');
  if (!fs.existsSync(manifestPath) || !fs.statSync(manifestPath).isFile()) throw new Error('This folder does not contain manifest.json.');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { name?: string; version?: string; permissions?: string[]; host_permissions?: string[] };
  if (!manifest.name || !manifest.version) throw new Error('The extension manifest needs a name and version.');
  const permissions = [...(manifest.permissions ?? []), ...(manifest.host_permissions ?? [])];
  if (!approved && !await requestExtensionInstallApproval(manifest.name, permissions)) return { canceled: true, extensions: ses.extensions.getAllExtensions().map(extensionInfo) };
  const extension = await ses.extensions.loadExtension(folder);
  rememberExtension(profileId, extension);
  return { canceled: false, extensions: ses.extensions.getAllExtensions().map(extensionInfo) };
}

async function downloadStoreExtension(extensionId: string, profileId: string) {
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error('This is not a valid Chrome Web Store extension link.');
  const params = new URLSearchParams({ response: 'redirect', prodversion: process.versions.chrome || '131.0.0.0', acceptformat: 'crx2,crx3', x: `id=${extensionId}&installsource=ondemand&uc` });
  const response = await fetch(`https://clients2.google.com/service/update2/crx?${params.toString()}`, { redirect: 'follow' });
  if (!response.ok) throw new Error(`The Chrome Web Store download failed (${response.status}).`);
  const size = Number(response.headers.get('content-length') ?? 0);
  if (size > 100 * 1024 * 1024) throw new Error('This extension package is larger than Vesper allows.');
  const packageBuffer = Buffer.from(await response.arrayBuffer());
  if (packageBuffer.length > 100 * 1024 * 1024 || packageBuffer.length < 16 || packageBuffer.toString('ascii', 0, 4) !== 'Cr24') throw new Error('The extension store returned an invalid package.');
  const crxVersion = packageBuffer.readUInt32LE(4);
  let zipStart = 0;
  if (crxVersion === 3) zipStart = 12 + packageBuffer.readUInt32LE(8);
  else if (crxVersion === 2) zipStart = 16 + packageBuffer.readUInt32LE(8) + packageBuffer.readUInt32LE(12);
  else throw new Error(`Unsupported extension package version: ${crxVersion}.`);
  if (zipStart >= packageBuffer.length) throw new Error('The extension package is incomplete.');

  const root = path.join(app.getPath('userData'), 'store-extensions', safeProfileId(profileId));
  const installPath = path.join(root, extensionId);
  fs.mkdirSync(root, { recursive: true });
  const temporary = fs.mkdtempSync(path.join(root, '.install-'));
  const unpackedPath = path.join(temporary, 'unpacked');
  try {
    await extractExtensionArchive(packageBuffer.subarray(zipStart), unpackedPath);
    const manifestPath = path.join(unpackedPath, 'manifest.json');
    if (!fs.existsSync(manifestPath)) throw new Error('The downloaded package has no extension manifest.');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { name?: string; version?: string; permissions?: string[]; host_permissions?: string[] };
    if (!manifest.name || !manifest.version) throw new Error('The downloaded extension manifest is invalid.');
    if (!await requestExtensionInstallApproval(manifest.name, [...(manifest.permissions ?? []), ...(manifest.host_permissions ?? [])])) return null;
    fs.rmSync(installPath, { recursive: true, force: true });
    fs.renameSync(unpackedPath, installPath);
    return installPath;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

function extensionPopupPath(extension: Electron.Extension): string | null {
  const manifest = extension.manifest as { action?: { default_popup?: string }; browser_action?: { default_popup?: string } };
  const popup = manifest.action?.default_popup || manifest.browser_action?.default_popup;
  if (!popup) return null;
  return `${extension.url}/${popup.replace(/^\/+/, '')}`;
}

function originFor(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null;
  } catch { return null; }
}

function permissionsFilePath() {
  return path.join(app.getPath('userData'), 'site-permissions.json');
}

function loadPermissionRules() {
  try {
    const parsed = JSON.parse(fs.readFileSync(permissionsFilePath(), 'utf8')) as PermissionRules;
    permissionRules = Object.fromEntries(Object.entries(parsed).filter(([origin, permissions]) =>
      Boolean(originFor(origin)) && Array.isArray(permissions),
    ).map(([origin, permissions]) => [origin, permissions.flatMap(permission =>
      (permission as string) === 'media' ? ['camera', 'microphone'] : CONTROLLED_PERMISSIONS.has(permission as PermissionName) ? [permission] : [],
    )]));
  } catch { permissionRules = {}; }
}

function savePermissionRules() {
  fs.writeFileSync(permissionsFilePath(), JSON.stringify(permissionRules, null, 2), 'utf8');
}

function passwordVaultPath() {
  return path.join(app.getPath('userData'), 'saved-passwords.json');
}

function passwordManagerSettingsPath() {
  return path.join(app.getPath('userData'), 'password-manager-settings.json');
}

function loadPasswordManagerSettings() {
  try {
    const value = JSON.parse(fs.readFileSync(passwordManagerSettingsPath(), 'utf8')) as { enabled?: unknown };
    passwordManagerEnabled = value.enabled !== false;
  } catch { passwordManagerEnabled = true; }
}

function savePasswordManagerSettings() {
  fs.writeFileSync(passwordManagerSettingsPath(), JSON.stringify({ enabled: passwordManagerEnabled }, null, 2), 'utf8');
}

async function passwordEncryptionAvailable() {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
  return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
}

async function readPasswordVault(): Promise<PasswordVault> {
  if (!fs.existsSync(passwordVaultPath())) return {};
  if (!(await passwordEncryptionAvailable())) throw new Error('Vesper could not find secure operating-system storage for passwords on this device.');
  const file = JSON.parse(await fs.promises.readFile(passwordVaultPath(), 'utf8')) as { version?: number; encrypted?: string };
  if (file.version !== 1 || typeof file.encrypted !== 'string') throw new Error('The saved-password vault could not be read.');
  const decrypted = await safeStorage.decryptStringAsync(Buffer.from(file.encrypted, 'base64'));
  const vault = Object.fromEntries(Object.entries(JSON.parse(decrypted.result) as PasswordVault).filter(([, records]) => Array.isArray(records)));
  if (decrypted.shouldReEncrypt) await writePasswordVault(vault);
  return vault;
}

async function writePasswordVault(vault: PasswordVault) {
  if (!(await passwordEncryptionAvailable())) throw new Error('Vesper could not find secure operating-system storage for passwords on this device.');
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(vault));
  const destination = passwordVaultPath();
  const temporary = `${destination}.${process.pid}.tmp`;
  await fs.promises.writeFile(temporary, JSON.stringify({ version: 1, encrypted: encrypted.toString('base64') }), { encoding: 'utf8', mode: 0o600 });
  await fs.promises.rename(temporary, destination);
}

async function listPasswordSummaries() {
  const vault = await readPasswordVault();
  return (vault[browserProfileId] ?? []).map(({ id, origin, username, createdAt, lastUsedAt }) => ({ id, origin, username, createdAt, lastUsedAt }));
}

async function removeSavedPassword(id: string) {
  const vault = await readPasswordVault();
  vault[browserProfileId] = (vault[browserProfileId] ?? []).filter(record => record.id !== id);
  await writePasswordVault(vault);
  return listPasswordSummaries();
}

async function clearSavedPasswords() {
  const vault = await readPasswordVault();
  delete vault[browserProfileId];
  await writePasswordVault(vault);
}

function validatedPasswordMessage(contents: WebContents, value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as { pageUrl?: unknown; actionOrigin?: unknown; username?: unknown; password?: unknown };
  if (typeof candidate.pageUrl !== 'string' || typeof candidate.actionOrigin !== 'string' || typeof candidate.username !== 'string' || typeof candidate.password !== 'string') return null;
  const senderOrigin = originFor(contents.getURL());
  const pageOrigin = originFor(candidate.pageUrl);
  const actionOrigin = originFor(candidate.actionOrigin);
  if (!senderOrigin || !senderOrigin.startsWith('https://') || senderOrigin !== pageOrigin || senderOrigin !== actionOrigin) return null;
  if (!candidate.password.length || candidate.password.length > 4096 || candidate.username.length > 512) return null;
  return { origin: senderOrigin, username: candidate.username, password: candidate.password };
}

const passwordPromptCooldown = new Map<string, number>();
const pendingPasswordPrompts = new Map<string, (choice: number | null) => void>();
function requestPasswordPrompt(prompt: { kind: 'save' | 'autofill'; origin: string; username?: string; usernames?: string[] }) {
  if (!mainWindow || mainWindow.isDestroyed()) return Promise.resolve<number | null>(null);
  const id = randomUUID();
  return new Promise<number | null>(resolve => {
    const timeout = setTimeout(() => {
      pendingPasswordPrompts.delete(id);
      resolve(null);
    }, 120_000);
    pendingPasswordPrompts.set(id, choice => {
      clearTimeout(timeout);
      resolve(choice);
    });
    mainWindow!.webContents.send('passwords:prompt', { id, ...prompt });
  });
}

async function offerPasswordSave(contents: WebContents, payload: unknown, profileId: string) {
  if (!passwordManagerEnabled || !mainWindow || mainWindow.isDestroyed()) return;
  const candidate = validatedPasswordMessage(contents, payload);
  if (!candidate) return;
  const promptKey = `${profileId}\n${candidate.origin}\n${candidate.username}`;
  const now = Date.now();
  if ((passwordPromptCooldown.get(promptKey) ?? 0) > now) return;
  passwordPromptCooldown.set(promptKey, now + 8000);
  setTimeout(async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const host = new URL(candidate.origin).hostname;
    const safeUsername = candidate.username.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128);
    const result = await requestPasswordPrompt({ kind: 'save', origin: candidate.origin, username: safeUsername });
    if (result !== 0) return;
    try {
      const vault = await readPasswordVault();
      const records = vault[profileId] ?? [];
      const existing = records.find(record => record.origin === candidate.origin && record.username === candidate.username);
      const record: PasswordRecord = existing
        ? { ...existing, password: candidate.password, lastUsedAt: Date.now() }
        : { id: randomUUID(), ...candidate, createdAt: Date.now(), lastUsedAt: Date.now() };
      vault[profileId] = existing ? records.map(item => item.id === existing.id ? record : item) : [record, ...records];
      await writePasswordVault(vault);
    } catch (error) {
      console.error('Vesper could not save this password:', error);
      console.error('Vesper could not securely save this password.', error);
    }
  }, 900);
}

async function offerPasswordAutofill(contents: WebContents, payload: unknown, profileId: string) {
  if (!passwordManagerEnabled || !payload || typeof payload !== 'object') return;
  const pageUrl = (payload as { pageUrl?: unknown }).pageUrl;
  if (typeof pageUrl !== 'string') return;
  const origin = originFor(contents.getURL());
  if (!origin || !origin.startsWith('https://') || originFor(pageUrl) !== origin) return;
  try {
    const vault = await readPasswordVault();
    const records = (vault[profileId] ?? []).filter(record => record.origin === origin).sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    if (records.length === 0) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const options = records.slice(0, 5);
    const host = new URL(origin).hostname;
    const labels = options.map(record => (record.username || 'Saved sign-in').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60));
    const result = await requestPasswordPrompt({ kind: 'autofill', origin, usernames: labels });
    if (result === null || result < 0 || result >= options.length) return;
    const chosen = options[result];
    chosen.lastUsedAt = Date.now();
    await writePasswordVault(vault);
    if (!contents.isDestroyed() && originFor(contents.getURL()) === origin) {
      contents.send('vesper-password:fill', { origin, username: chosen.username, password: chosen.password });
    }
  } catch (error) {
    console.warn('Vesper password autofill was unavailable:', error);
  }
}

function applyBlockerState(ses: Electron.Session) {
  const selected = !shieldEnabled || shieldLevel === 'Permissive'
    ? null
    : shieldLevel === 'Balanced' ? balancedBlocker : strictBlocker;
  const current = activeBlockers.get(ses) ?? null;
  if (current === selected) return;
  if (current?.isBlockingEnabled(ses)) current.disableBlockingInSession(ses);
  if (selected) selected.enableBlockingInSession(ses);
  activeBlockers.set(ses, selected);
}

function shieldStatus() {
  return {
    state: blockerLoadState,
    enabled: blockerLoadState === 'ready' && shieldEnabled && shieldLevel !== 'Permissive',
    level: shieldLevel,
    message: blockerLoadMessage,
  } as const;
}

function publishShieldStatus() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shield:status', shieldStatus());
}

function trackBlockedRequests(engine: ElectronBlocker) {
  const onBeforeRequest = engine.onBeforeRequest.bind(engine);
  engine.onBeforeRequest = (details, callback) => {
    onBeforeRequest(details, response => {
      if (response.cancel || response.redirectURL) {
        blockedRequestBatch += 1;
        if (!blockedRequestTimer) {
          blockedRequestTimer = setTimeout(() => {
            const count = blockedRequestBatch;
            blockedRequestBatch = 0;
            blockedRequestTimer = null;
            if (count > 0 && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shield:blocked', { count });
          }, 350);
        }
      }
      callback(response);
    });
  };
}

async function setupBlocker(ses: Electron.Session) {
  if (strictBlocker && balancedBlocker) {
    applyBlockerState(ses);
    publishShieldStatus();
    return;
  }
  blockerLoadState = 'loading';
  blockerLoadMessage = '';
  publishShieldStatus();
  try {
    const cacheDirectory = path.join(app.getPath('userData'), 'filter-cache');
    fs.mkdirSync(cacheDirectory, { recursive: true });
    const [balanced, strict] = await Promise.all([
      ElectronBlocker.fromPrebuiltAdsOnly(fetch, {
        path: path.join(cacheDirectory, 'ads-only.bin'),
        read: fs.promises.readFile,
        write: fs.promises.writeFile,
      }),
      ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
        path: path.join(cacheDirectory, 'ads-and-tracking.bin'),
        read: fs.promises.readFile,
        write: fs.promises.writeFile,
      }),
    ]);
    balancedBlocker = balanced;
    strictBlocker = strict;
    trackBlockedRequests(balanced);
    trackBlockedRequests(strict);
    blockerLoadState = 'ready';
    applyBlockerState(ses);
    publishShieldStatus();
  } catch (error) {
    blockerLoadState = 'unavailable';
    blockerLoadMessage = error instanceof Error ? error.message.slice(0, 220) : 'Filter lists could not be loaded.';
    publishShieldStatus();
    console.warn('Vesper blocker failed to initialize:', error);
  }
}

function wireSession(ses: Electron.Session) {
  if (wiredSessions.has(ses)) return;
  wiredSessions.add(ses);
  const configuredDownloadPath = downloadPath || app.getPath('downloads');
  try {
    fs.mkdirSync(configuredDownloadPath, { recursive: true });
    ses.setDownloadPath(configuredDownloadPath);
  } catch (error) {
    console.warn('Could not set the browser download folder; using Windows Downloads.', error);
    downloadPath = app.getPath('downloads');
    ses.setDownloadPath(downloadPath);
  }
  ses.setUserAgent(chromeUserAgent());

  // Each site permission remains off until the user approves it for that origin.
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const origin = originFor(details?.requestingUrl || webContents?.getURL() || '');
    if (!origin || (permission !== 'media' && !CONTROLLED_PERMISSIONS.has(permission as PermissionName))) { callback(false); return; }
    const requested: PermissionName[] = permission === 'media'
      ? [
          ...(('mediaTypes' in details && details.mediaTypes?.includes('video')) ? ['camera' as const] : []),
          ...(('mediaTypes' in details && details.mediaTypes?.includes('audio')) ? ['microphone' as const] : []),
        ]
      : permission === 'geolocation' ? ['geolocation']
        : permission === 'notifications' ? ['notifications']
          : permission === 'clipboard-sanitized-write' ? ['clipboard-sanitized-write'] : [];
    if (!requested.length) { callback(false); return; }
    if (requested.every(item => permissionRules[origin]?.includes(item))) { callback(true); return; }
    if (!mainWindow || mainWindow.isDestroyed()) { callback(false); return; }
    const id = `permission-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timer = setTimeout(() => {
      pendingPermissionRequests.delete(id);
      callback(false);
    }, 60_000);
    pendingPermissionRequests.set(id, {
      timer,
      respond: (allow, remember) => {
        if (remember && allow) {
          const rules = new Set(permissionRules[origin] ?? []);
          requested.forEach(item => rules.add(item));
          permissionRules[origin] = [...rules];
          savePermissionRules();
        }
        callback(allow);
      },
    });
    mainWindow.webContents.send('permissions:request', { id, origin, permissions: requested });
  });
  ses.setPermissionCheckHandler((webContents, permission) => {
    const origin = webContents ? originFor(webContents.getURL()) : null;
    const required: PermissionName[] = permission === 'media' ? ['camera', 'microphone'] : [permission as PermissionName];
    return Boolean(origin && (permission === 'media' || CONTROLLED_PERMISSIONS.has(permission as PermissionName)) && required.every(item => permissionRules[origin]?.includes(item)));
  });

  ses.on('will-download', (_event, item) => {
    const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    downloadItems.set(id, item);
    // Set the destination synchronously before Chromium can show a Save As
    // prompt. Downloads go straight to the selected folder, or Windows Downloads.
    let destinationDirectory = downloadPath || app.getPath('downloads');
    try {
      fs.mkdirSync(destinationDirectory, { recursive: true });
      item.setSavePath(downloadDestination(destinationDirectory, item.getFilename()));
    } catch (error) {
      console.warn('Selected download folder is unavailable; falling back to Downloads.', error);
      destinationDirectory = app.getPath('downloads');
      try {
        fs.mkdirSync(destinationDirectory, { recursive: true });
        item.setSavePath(downloadDestination(destinationDirectory, item.getFilename()));
      } catch (fallbackError) {
        console.error('Could not set a download destination:', fallbackError);
        downloadItems.delete(id);
        return;
      }
    }

    mainWindow?.webContents.send('download:started', {
      id,
      fileName: item.getFilename(),
      url: item.getURL(),
      totalBytes: item.getTotalBytes(),
      receivedBytes: 0,
      state: 'progressing',
      startTime: Date.now(),
      savePath: item.getSavePath(),
    });

    item.on('updated', (_e, state) => {
      mainWindow?.webContents.send('download:progress', {
        id,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        state: state === 'interrupted' ? 'interrupted' : 'progressing',
        savePath: item.getSavePath(),
      });
    });

    item.once('done', (_e, state) => {
      mainWindow?.webContents.send('download:done', {
        id,
        state: state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted',
        savePath: item.getSavePath(),
        completedAt: Date.now(),
      });
      downloadItems.delete(id);
    });
  });

  applyBlockerState(ses);
}

function attachWebContents(contents: WebContents) {
  const isDev = process.env.NODE_ENV === 'development';
  const contentProfileId = browserProfileId;
  contents.on('ipc-message', (_event, channel, payload) => {
    if (channel === 'vesper-password:submit') void offerPasswordSave(contents, payload, contentProfileId);
    else if (channel === 'vesper-password:request-autofill') void offerPasswordAutofill(contents, payload, contentProfileId);
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (isGoogleSignInUrl(url)) {
      void askToContinueGoogleSignIn(contents, url);
      return { action: 'deny' };
    }
    if (isNavigableUrl(url)) mainWindow?.webContents.send('browser:new-tab', url);
    else if (isRobloxAppLink(url)) openRobloxAppLink(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => handleWebviewNavigation(event, url, contents));
  contents.on('will-redirect', (event, url) => handleWebviewNavigation(event, url, contents));

  contents.on('context-menu', (_event, params) => {
    const template: Electron.MenuItemConstructorOptions[] = [];

    if (params.linkURL) {
      if (isRobloxAppLink(params.linkURL)) {
        template.push({ label: 'Open in Roblox', click: () => openRobloxAppLink(params.linkURL) });
      } else if (isNavigableUrl(params.linkURL)) {
        template.push({
          label: 'Open link in new tab',
          click: () => mainWindow?.webContents.send('browser:new-tab', params.linkURL),
        });
      }
      template.push(
        { label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' },
      );
    }

    if (params.hasImageContents && params.srcURL) {
      template.push(
        {
          label: 'Open image in new tab',
          click: () => mainWindow?.webContents.send('browser:new-tab', params.srcURL),
        },
        {
          label: 'Copy image address',
          click: () => clipboard.writeText(params.srcURL),
        },
        { type: 'separator' },
      );
    }

    if (params.selectionText) {
      template.push(
        { role: 'copy' },
        {
          label: `Search for “${params.selectionText.slice(0, 32)}”`,
          click: () => {
            const q = encodeURIComponent(params.selectionText.trim());
            mainWindow?.webContents.send(
              'browser:new-tab',
              `https://www.google.com/search?q=${q}`,
            );
          },
        },
        { type: 'separator' },
      );
    }

    template.push(
      { role: 'paste' },
      { role: 'selectAll' },
      { type: 'separator' },
      {
        label: 'Back',
        enabled: contents.navigationHistory.canGoBack(),
        click: () => contents.navigationHistory.goBack(),
      },
      {
        label: 'Forward',
        enabled: contents.navigationHistory.canGoForward(),
        click: () => contents.navigationHistory.goForward(),
      },
      { label: 'Reload', click: () => contents.reload() },
      { type: 'separator' },
    );

    if (isDev) {
      template.push({ label: 'Inspect', click: () => contents.inspectElement(params.x, params.y) });
    }

    Menu.buildFromTemplate(template).popup({ window: mainWindow ?? undefined });
  });
}

function createWindow() {
  const isDev = process.env.NODE_ENV === 'development';

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 920,
    minHeight: 600,
    frame: false,
    title: 'Vesper',
    icon: path.join(__dirname, '../dist/vesper-planet-purple.png'),
    backgroundColor: '#0b0c10',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [
        `--vesper-app-version=${app.getVersion()}`,
        ...(setupAfterInstall ? ['--vesper-setup-after-install'] : []),
        ...(freshInstallId ? [`--vesper-fresh-install=${freshInstallId}`] : []),
      ],
      sandbox: true,
    },
  });

  const previewConfirmation = process.argv.includes('--preview-confirmation');
  if (isDev) {
    mainWindow.loadURL(previewConfirmation ? 'http://localhost:5173/?preview=confirmation' : 'http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'), previewConfirmation ? { query: { preview: 'confirmation' } } : undefined);
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (!pendingExternalUrls.length) return;
    setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      for (const url of pendingExternalUrls.splice(0)) mainWindow.webContents.send('browser:new-tab', url);
    }, 250);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    if (process.argv.includes('--setup') || process.argv.includes('--fresh') || process.argv.includes('--reset')) {
      mainWindow?.webContents.executeJavaScript(`
        localStorage.removeItem('vesper_onboarding_done');
        window.dispatchEvent(new Event('vesper:run-setup'));
      `).catch(() => {});
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupAutoUpdates() {
  if (!app.isPackaged || updatesInitialized) return;
  updatesInitialized = true;

  // Never forward app-specific headers to a redirected asset host.
  (autoUpdater as typeof autoUpdater & { crossOriginHeaders: () => string[] }).crossOriginHeaders = () => [];
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => mainWindow?.webContents.send('update:status', { state: 'checking' }));
  autoUpdater.on('update-available', (info) => mainWindow?.webContents.send('update:status', { state: 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => mainWindow?.webContents.send('update:status', { state: 'up-to-date' }));
  autoUpdater.on('download-progress', (progress) => mainWindow?.webContents.send('update:status', { state: 'downloading', percent: Math.round(progress.percent) }));
  autoUpdater.on('update-downloaded', (info) => mainWindow?.webContents.send('update:status', { state: 'ready', version: info.version }));
  autoUpdater.on('error', (error) => mainWindow?.webContents.send('update:status', { state: 'error', message: error.message }));

  setTimeout(() => { void autoUpdater.checkForUpdates(); }, 12_000);
}


let sqlJsPromise: Promise<any> | null = null;

function getSqlJs(): Promise<any> {
  sqlJsPromise ??= Promise.resolve().then(() => {
    const initSqlJs: () => Promise<any> = require('sql.js/dist/sql-wasm-inline.js');
    return initSqlJs();
  });
  return sqlJsPromise;
}

async function browserProfiles() {
  const roots: { id: string; name: string; base: string }[] = [];
  const appData = app.getPath('appData');
  const home = app.getPath('home');
  if (process.platform === 'win32') {
    roots.push({ id: 'chrome', name: 'Google Chrome', base: path.join(appData, '..', 'Local', 'Google', 'Chrome', 'User Data') });
    roots.push({ id: 'edge', name: 'Microsoft Edge', base: path.join(appData, '..', 'Local', 'Microsoft', 'Edge', 'User Data') });
    roots.push({ id: 'brave', name: 'Brave', base: path.join(appData, '..', 'Local', 'BraveSoftware', 'Brave-Browser', 'User Data') });
    roots.push({ id: 'arc', name: 'Arc', base: path.join(appData, '..', 'Local', 'Packages', 'TheBrowserCompany.Arc_ttt1ap7aakyb4', 'LocalCache', 'Local', 'Arc', 'User Data') });
  } else if (process.platform === 'darwin') {
    roots.push({ id: 'chrome', name: 'Google Chrome', base: path.join(home, 'Library/Application Support/Google/Chrome') });
    roots.push({ id: 'arc', name: 'Arc', base: path.join(home, 'Library/Application Support/Arc') });
    roots.push({ id: 'brave', name: 'Brave', base: path.join(home, 'Library/Application Support/BraveSoftware/Brave-Browser') });
  } else {
    roots.push({ id: 'chrome', name: 'Google Chrome', base: path.join(home, '.config/google-chrome') });
    roots.push({ id: 'arc', name: 'Arc', base: path.join(home, '.config/arc') });
    roots.push({ id: 'brave', name: 'Brave', base: path.join(home, '.config/BraveSoftware/Brave-Browser') });
  }
  return Promise.all(roots.map(async (browser) => {
    let profiles: { name: string; bookmarksPath: string; historyPath: string; bookmarkCount: number; historyCount: number }[] = [];
    if (fs.existsSync(browser.base)) {
      try {
        profiles = await Promise.all(fs.readdirSync(browser.base, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && (entry.name === 'Default' || entry.name.startsWith('Profile ')))
          .map(async (entry) => {
            const bookmarksPath = path.join(browser.base, entry.name, 'Bookmarks');
            const historyPath = path.join(browser.base, entry.name, 'History');
            let bookmarkCount = 0;
            let historyCount = 0;
            if (fs.existsSync(bookmarksPath)) {
              try { bookmarkCount = readChromiumBookmarks(bookmarksPath).length; } catch { /* browser may be writing this file */ }
            }
            if (fs.existsSync(historyPath)) {
              try { historyCount = await countChromiumHistory(historyPath); } catch { /* browser may be writing this file */ }
            }
            return { name: entry.name, bookmarksPath, historyPath, bookmarkCount, historyCount };
          }));
      } catch { /* inaccessible profiles are reported as unavailable */ }
    }
    return { id: browser.id, name: browser.name, available: fs.existsSync(browser.base), profiles };
  }));
}

function readChromiumBookmarks(filePath: string) {
  const root = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const bookmarks: { title: string; url: string; folder: string }[] = [];
  const walk = (node: any, folder = 'Imported') => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'url' && typeof node.url === 'string' && /^https?:\/\//i.test(node.url)) {
      bookmarks.push({ title: String(node.name || node.url), url: node.url, folder });
    } else if (Array.isArray(node.children)) {
      const next = node.name && node.name !== 'Bookmarks bar' && node.name !== 'Other bookmarks' ? String(node.name) : folder;
      node.children.forEach((child: unknown) => walk(child, next));
    }
  };
  walk(root.roots);
  return bookmarks;
}

async function readChromiumHistory(filePath: string, limit = 5000) {
  const copyPath = path.join(os.tmpdir(), `vesper-history-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
  try {
    // Chromium keeps the live database locked. A temporary copy allows read-only import.
    fs.copyFileSync(filePath, copyPath);
    const SQL = await getSqlJs();
    const database = new SQL.Database(fs.readFileSync(copyPath));
    try {
      const result = database.exec(`
        SELECT url, title, last_visit_time
        FROM urls
        WHERE url LIKE 'http%'
        ORDER BY last_visit_time DESC
        LIMIT ${Math.max(1, Math.min(limit, 5000))}
      `);
      const [table] = result;
      if (!table) return [];
      return table.values.map((row: [string, string, number]) => ({
        url: String(row[0]),
        title: String(row[1] || row[0]),
        visitedAt: Math.max(0, Math.floor(Number(row[2]) / 1000 - 11644473600000)),
      }));
    } finally { database.close(); }
  } finally {
    try { fs.unlinkSync(copyPath); } catch { /* temporary file cleanup is best effort */ }
  }
}

async function countChromiumHistory(filePath: string) {
  const copyPath = path.join(os.tmpdir(), `vesper-history-count-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
  try {
    fs.copyFileSync(filePath, copyPath);
    const SQL = await getSqlJs();
    const database = new SQL.Database(fs.readFileSync(copyPath));
    try {
      const [table] = database.exec(`SELECT COUNT(*) AS count FROM urls WHERE url LIKE 'http%'`);
      return Number(table?.values[0]?.[0] ?? 0);
    } finally { database.close(); }
  } finally {
    try { fs.unlinkSync(copyPath); } catch { /* temporary file cleanup is best effort */ }
  }
}

function decodeBookmarkText(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function readHtmlBookmarks(filePath: string) {
  const html = fs.readFileSync(filePath, 'utf8');
  const bookmarks: { title: string; url: string; folder: string }[] = [];
  const anchor = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (let match = anchor.exec(html); match; match = anchor.exec(html)) {
    const url = decodeBookmarkText(match[1]);
    if (/^https?:\/\//i.test(url)) {
      bookmarks.push({ title: decodeBookmarkText(match[2]) || url, url, folder: 'Imported bookmarks' });
    }
  }
  return bookmarks;
}

function registerIpcHandlers() {
  ipcMain.handle('browser:set-default', async () => registerAsDefaultBrowser());
  ipcMain.handle('profiles:activate', async (_event, value: unknown) => {
    browserProfileId = safeProfileId(value);
    saveActiveProfile();
    const ses = browseSession();
    wireSession(ses);
    applyBlockerState(ses);
    return { activeProfileId: browserProfileId, extensions: await restoreExtensionsForProfile(browserProfileId, ses) };
  });
  ipcMain.handle('extensions:list', async () => browseSession().extensions.getAllExtensions().map(extensionInfo));
  ipcMain.handle('extensions:choose-folder', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, { title: 'Choose an unpacked extension folder', properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });
  ipcMain.handle('extensions:install', async (_event, folderPath: unknown) => {
    if (typeof folderPath !== 'string' || !path.isAbsolute(folderPath)) throw new Error('Choose a valid extension folder.');
    const result = await installExtensionFolder(folderPath, browseSession(), browserProfileId);
    return result;
  });
  ipcMain.handle('extensions:install-store', async (_event, extensionId: unknown) => {
    if (typeof extensionId !== 'string') throw new Error('Invalid store extension link.');
    const installPath = await downloadStoreExtension(extensionId, browserProfileId);
    if (!installPath) return { canceled: true, extensions: browseSession().extensions.getAllExtensions().map(extensionInfo) };
    const result = await installExtensionFolder(installPath, browseSession(), browserProfileId, true);
    return result;
  });
  ipcMain.handle('extensions:remove', (_event, extensionId: unknown) => {
    if (typeof extensionId !== 'string') throw new Error('Invalid extension id.');
    const ses = browseSession();
    ses.extensions.removeExtension(extensionId);
    const saved = readStoredExtensions();
    saved[browserProfileId] = (saved[browserProfileId] ?? []).filter(item => item.id !== extensionId);
    writeStoredExtensions(saved);
    return ses.extensions.getAllExtensions().map(extensionInfo);
  });
  ipcMain.handle('extensions:open-popup', async (_event, extensionId: unknown) => {
    if (typeof extensionId !== 'string') return false;
    const extension = browseSession().extensions.getExtension(extensionId);
    if (!extension) return false;
    const url = extensionPopupPath(extension);
    if (!url) return false;
    const popup = new BrowserWindow({ width: 380, height: 560, parent: mainWindow ?? undefined, show: false, autoHideMenuBar: true, webPreferences: { session: browseSession(), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    await popup.loadURL(url);
    popup.show();
    return true;
  });

  ipcMain.handle('import:list-browsers', async () => (await browserProfiles()).map(({ id, name, available, profiles }) => ({ id, name, available, profiles: profiles.map(({ name: profileName, bookmarkCount, historyCount }) => ({ name: profileName, bookmarkCount, historyCount })) })));
  ipcMain.handle('import:scan-browser', async (_e, browserId: string) => {
    const browser = (await browserProfiles()).find((candidate) => candidate.id === browserId);
    if (!browser) throw new Error('Unsupported browser.');
    return { id: browser.id, name: browser.name, available: browser.available, profiles: browser.profiles.map(({ name, bookmarkCount, historyCount }) => ({ name, bookmarkCount, historyCount })) };
  });
  ipcMain.handle('import:bookmarks', async (_e, browserId: string, profileName: string) => {
    const browser = (await browserProfiles()).find((b) => b.id === browserId);
    const profile = browser?.profiles.find((p) => p.name === profileName);
    if (!profile) throw new Error('Browser profile was not found. Close the browser and try again.');
    return readChromiumBookmarks(profile.bookmarksPath);
  });
  ipcMain.handle('import:history', async (_e, browserId: string, profileName: string) => {
    const browser = (await browserProfiles()).find((candidate) => candidate.id === browserId);
    const profile = browser?.profiles.find((candidate) => candidate.name === profileName);
    if (!profile || !fs.existsSync(profile.historyPath)) throw new Error('Browsing history was not found in this browser profile.');
    return await readChromiumHistory(profile.historyPath);
  });
  ipcMain.handle('import:bookmarks-html', async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import bookmarks',
      properties: ['openFile'],
      filters: [{ name: 'Bookmarks export', extensions: ['html', 'htm'] }],
    });
    if (result.canceled || !result.filePaths[0]) return [];
    return readHtmlBookmarks(result.filePaths[0]);
  });
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false);

  ipcMain.handle('shell:open-path', async (_e, filePath: string) => {
    if (filePath) await shell.openPath(filePath);
  });
  ipcMain.handle('shell:show-item', async (_e, filePath: string) => {
    if (filePath) shell.showItemInFolder(filePath);
  });
  ipcMain.handle('shell:open-external', async (_e, url: string) => {
    if (isNavigableUrl(url)) await shell.openExternal(url);
  });

  ipcMain.handle('dialog:select-folder', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Select Download Folder',
    });
    if (result.canceled || !result.filePaths[0]) return null;
    downloadPath = result.filePaths[0];
    fs.mkdirSync(downloadPath, { recursive: true });
    browseSession().setDownloadPath(downloadPath);
    return downloadPath;
  });

  ipcMain.handle('downloads:default-path', () => app.getPath('downloads'));
  ipcMain.handle('downloads:set-path', (_e, next: string) => {
    downloadPath = next || app.getPath('downloads');
    fs.mkdirSync(downloadPath, { recursive: true });
    browseSession().setDownloadPath(downloadPath);
    return downloadPath;
  });
  ipcMain.handle('downloads:cancel', (_e, id: string) => downloadItems.get(id)?.cancel());
  ipcMain.handle('downloads:pause', (_e, id: string) => downloadItems.get(id)?.pause());
  ipcMain.handle('downloads:resume', (_e, id: string) => {
    const item = downloadItems.get(id);
    if (item?.canResume()) item.resume();
  });

  ipcMain.handle('privacy:clear-site-data', async () => {
    await clearSessionSiteData(browseSession());
    return true;
  });

  ipcMain.handle('permissions:list', () => permissionRules);
  ipcMain.handle('backups:encrypt', async (event, payload: { passphrase?: unknown; data?: unknown; profileIds?: unknown }) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Backup requests must come from Vesper.');
    const passphrase = payload?.passphrase;
    const profileIds = payload?.profileIds;
    if (typeof passphrase !== 'string' || passphrase.length < 12 || passphrase.length > 256) throw new Error('Use a backup passphrase between 12 and 256 characters.');
    if (!payload.data || typeof payload.data !== 'object' || !Array.isArray(profileIds) || profileIds.length > 30 ||
      profileIds.some(id => typeof id !== 'string' || safeProfileId(id) !== id)) throw new Error('The backup data is invalid.');
    const ids = [...new Set(profileIds as string[])];
    const cookies: Record<string, Electron.Cookie[]> = {};
    for (const id of ids) cookies[id] = await profileSession(id).cookies.get({});
    const vault = await readPasswordVault();
    const archive = JSON.stringify({
      format: 'vesper-encrypted-backup', version: 2, createdAt: new Date().toISOString(),
      data: payload.data, secrets: { passwordVault: vault, passwordManagerEnabled, cookies },
    });
    if (archive.length > 100_000_000) throw new Error('This backup is larger than Vesper can package.');
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32), iv);
    const encrypted = Buffer.concat([cipher.update(archive, 'utf8'), cipher.final()]);
    return { format: 'vesper-encrypted-backup', version: 2, kdf: 'scrypt', cipher: 'aes-256-gcm',
      salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64') };
  });
  ipcMain.handle('backups:restore', async (event, payload: { passphrase?: unknown; envelope?: unknown }) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Backup requests must come from Vesper.');
    const passphrase = payload?.passphrase;
    const envelope = payload?.envelope as { format?: unknown; version?: unknown; salt?: unknown; iv?: unknown; tag?: unknown; data?: unknown } | undefined;
    if (typeof passphrase !== 'string' || passphrase.length < 1 || passphrase.length > 256 || !envelope ||
      envelope.format !== 'vesper-encrypted-backup' || envelope.version !== 2 ||
      ![envelope.salt, envelope.iv, envelope.tag, envelope.data].every(value => typeof value === 'string' && value.length < 150_000_000)) {
      throw new Error('That file is not a supported encrypted Vesper backup.');
    }
    const salt = Buffer.from(envelope.salt as string, 'base64');
    const iv = Buffer.from(envelope.iv as string, 'base64');
    const tag = Buffer.from(envelope.tag as string, 'base64');
    const ciphertext = Buffer.from(envelope.data as string, 'base64');
    if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || ciphertext.length > 100_000_000) throw new Error('The encrypted backup has invalid data.');
    let archive: { data?: unknown; secrets?: { passwordVault?: unknown; passwordManagerEnabled?: unknown; cookies?: unknown } };
    try {
      const decipher = createDecipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32), iv);
      decipher.setAuthTag(tag);
      const decoded = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      archive = JSON.parse(decoded);
    } catch { throw new Error('Could not decrypt this backup. Check the passphrase and file.'); }
    const rawVault = archive.secrets?.passwordVault;
    const rawCookies = archive.secrets?.cookies;
    const validVault = !!rawVault && typeof rawVault === 'object' && !Array.isArray(rawVault) && Object.entries(rawVault).every(([id, records]) =>
      safeProfileId(id) === id && Array.isArray(records) && records.every(record => !!record && typeof record === 'object' &&
        typeof record.id === 'string' && typeof record.origin === 'string' && typeof record.username === 'string' &&
        typeof record.password === 'string' && typeof record.createdAt === 'number' && typeof record.lastUsedAt === 'number'));
    const validCookies = !!rawCookies && typeof rawCookies === 'object' && !Array.isArray(rawCookies) && Object.entries(rawCookies).every(([id, cookies]) =>
      safeProfileId(id) === id && Array.isArray(cookies) && cookies.every(cookie => !!cookie && typeof cookie === 'object' &&
        typeof cookie.name === 'string' && typeof cookie.value === 'string' && typeof cookie.domain === 'string'));
    const backupData = archive.data as Record<string, unknown> | undefined;
    const requiredArrays = ['profiles', 'tabs', 'workspaces', 'bookmarks', 'bookmarkFolders', 'pinnedApps', 'recentlyClosedTabs', 'history'];
    const validData = !!backupData && requiredArrays.every(key => Array.isArray(backupData[key])) &&
      (backupData.profiles as unknown[]).every(profile => !!profile && typeof profile === 'object' &&
        typeof (profile as { id?: unknown }).id === 'string' && safeProfileId((profile as { id: string }).id) === (profile as { id: string }).id);
    if (!validData || !archive.secrets || !validVault || !validCookies) {
      throw new Error('The decrypted backup is incomplete.');
    }
    const cookiesByProfile = rawCookies as Record<string, Electron.Cookie[]>;
    const ids = Object.keys(cookiesByProfile).map(safeProfileId);
    await writePasswordVault(archive.secrets.passwordVault as PasswordVault);
    if (typeof archive.secrets.passwordManagerEnabled === 'boolean') {
      passwordManagerEnabled = archive.secrets.passwordManagerEnabled;
      savePasswordManagerSettings();
    }
    let restoredCookies = 0;
    for (const id of ids) {
      const ses = profileSession(id);
      for (const cookie of await ses.cookies.get({})) {
        const host = cookie.domain?.replace(/^\./, '');
        if (!host) continue;
        await ses.cookies.remove(`${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`, cookie.name);
      }
      for (const cookie of (cookiesByProfile[id] ?? []).slice(0, 50_000)) {
        const host = cookie.domain?.replace(/^\./, '');
        if (!host || !/^[a-z0-9.-]+$/i.test(host) || !cookie.name || typeof cookie.value !== 'string' ||
          (cookie.expirationDate !== undefined && cookie.expirationDate <= Date.now() / 1000)) continue;
        const details: Electron.CookiesSetDetails = {
          url: `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`,
          name: cookie.name, value: cookie.value, path: cookie.path || '/', secure: cookie.secure,
          httpOnly: cookie.httpOnly, sameSite: cookie.sameSite,
          ...(!cookie.hostOnly && cookie.domain ? { domain: cookie.domain } : {}),
          ...(cookie.expirationDate ? { expirationDate: cookie.expirationDate } : {}),
        };
        await ses.cookies.set(details);
        restoredCookies++;
      }
    }
    const vault = rawVault as PasswordVault;
    return { data: archive.data, restoredCookies, restoredPasswords: Object.values(vault).reduce((sum, records) => sum + (Array.isArray(records) ? records.length : 0), 0) };
  });
  ipcMain.on('permissions:respond', (event, payload: { id?: unknown; allow?: unknown; remember?: unknown }) => {
    if (event.sender !== mainWindow?.webContents || typeof payload?.id !== 'string') return;
    const pending = pendingPermissionRequests.get(payload.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingPermissionRequests.delete(payload.id);
    pending.respond(payload.allow === true, payload.remember === true);
  });
  ipcMain.handle('permissions:set', (_event, origin: string, permission: PermissionName, allowed: boolean) => {
    const normalizedOrigin = originFor(origin);
    if (!normalizedOrigin || !CONTROLLED_PERMISSIONS.has(permission)) throw new Error('Invalid permission rule.');
    const rules = new Set(permissionRules[normalizedOrigin] ?? []);
    if (allowed) rules.add(permission); else rules.delete(permission);
    if (rules.size === 0) delete permissionRules[normalizedOrigin];
    else permissionRules[normalizedOrigin] = [...rules];
    savePermissionRules();
    return permissionRules;
  });

  ipcMain.handle('passwords:list', async () => ({ enabled: passwordManagerEnabled, items: await listPasswordSummaries() }));
  ipcMain.on('passwords:prompt-response', (event, payload: unknown) => {
    if (event.sender !== mainWindow?.webContents || !payload || typeof payload !== 'object') return;
    const response = payload as { id?: unknown; choice?: unknown };
    if (typeof response.id !== 'string' || (response.choice !== null && (!Number.isInteger(response.choice) || (response.choice as number) < 0 || (response.choice as number) > 5))) return;
    const resolve = pendingPasswordPrompts.get(response.id);
    if (!resolve) return;
    pendingPasswordPrompts.delete(response.id);
    resolve(response.choice as number | null);
  });
  ipcMain.handle('passwords:set-enabled', (_event, enabled: unknown) => {
    passwordManagerEnabled = enabled === true;
    savePasswordManagerSettings();
    return passwordManagerEnabled;
  });
  ipcMain.handle('passwords:remove', async (_event, id: unknown) => {
    if (typeof id !== 'string' || id.length > 100) throw new Error('Invalid saved password.');
    return removeSavedPassword(id);
  });
  ipcMain.handle('passwords:clear', async () => {
    await clearSavedPasswords();
    return true;
  });

  ipcMain.handle('updates:check', async () => {
    if (!app.isPackaged) return { state: 'development' };
    await autoUpdater.checkForUpdates();
    return { state: 'checking' };
  });
  ipcMain.handle('updates:install', () => {
    if (app.isPackaged) autoUpdater.quitAndInstall();
  });

  ipcMain.handle('shield:status', () => shieldStatus());
  ipcMain.handle('shield:refresh', async () => {
    await setupBlocker(browseSession());
    return shieldStatus();
  });
  ipcMain.handle('shield:set', (_e, enabled: unknown, level: unknown) => {
    shieldEnabled = enabled === true;
    if (level === 'Strict' || level === 'Balanced' || level === 'Permissive') shieldLevel = level;
    applyBlockerState(browseSession());
    publishShieldStatus();
    return shieldStatus();
  });
}

app.setName('Vesper');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.vesper.browser');
}

app.commandLine.appendSwitch('enable-features', 'OverlayScrollbar,FluentOverlayScrollbar');

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const externalUrl = commandLine.find((argument) => isNavigableUrl(argument));
    if (externalUrl) queueExternalUrl(externalUrl);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    queueExternalUrl(url);
  });
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  downloadPath = app.getPath('downloads');
  loadActiveProfile();
  loadPermissionRules();
  loadPasswordManagerSettings();
  wireSession(browseSession());
  void setupBlocker(browseSession());
  registerIpcHandlers();
  await restoreExtensionsForProfile(browserProfileId, browseSession());

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event, webPreferences, params) => {
      if (!isNavigableUrl(params.src)) {
        event.preventDefault();
        return;
      }
      // The download listener must be installed on the exact session the
      // embedded page will use, before Chromium begins loading that page.
      const webviewSession = params.partition ? session.fromPartition(params.partition) : session.defaultSession;
      wireSession(webviewSession);
      webPreferences.nodeIntegration = false;
      webPreferences.nodeIntegrationInSubFrames = false;
      webPreferences.nodeIntegrationInWorker = false;
      webPreferences.webSecurity = true;
      webPreferences.allowRunningInsecureContent = false;
      webPreferences.sandbox = true;
      webPreferences.contextIsolation = true;
      webPreferences.preload = path.join(__dirname, 'webviewPreload.js');
    });
    if (contents.getType() === 'webview') {
      contents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown' || !mainWindow) return;
        const key = input.key.length === 1 ? input.key.toUpperCase() : input.key;
        const chord = [input.control && 'Ctrl', input.alt && 'Alt', input.shift && 'Shift',
          input.meta && 'Meta', key].filter(Boolean).join('+');
        if (!browserShortcutBindings.has(chord)) return;
        event.preventDefault();
        mainWindow.webContents.send('browser:shortcut', {
          key: input.key, ctrlKey: input.control, shiftKey: input.shift, altKey: input.alt, metaKey: input.meta,
        });
      });
      attachWebContents(contents);
    }
  });

  createWindow();
  const startupUrl = process.argv.find((argument) => isNavigableUrl(argument));
  if (startupUrl) queueExternalUrl(startupUrl);
  setupAutoUpdates();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
