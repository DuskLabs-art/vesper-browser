import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  shortcuts: {
    configure: (bindings: string[]) => ipcRenderer.send('browser:shortcut-bindings', bindings),
    onPressed: (callback: (input: { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, input: Parameters<typeof callback>[0]) => callback(input);
      ipcRenderer.on('browser:shortcut', listener);
      return () => ipcRenderer.removeListener('browser:shortcut', listener);
    },
  },
  setup: {
    requestedAfterInstall: process.argv.includes('--vesper-setup-after-install'),
    version: process.argv.find(arg => arg.startsWith('--vesper-app-version='))?.split('=')[1],
    freshInstallId: process.argv.find(arg => arg.startsWith('--vesper-fresh-install='))?.split('=')[1],
  },
  profiles: { activate: (profileId: string) => ipcRenderer.invoke('profiles:activate', profileId) },
  browser: { setAsDefault: () => ipcRenderer.invoke('browser:set-default') },
  extensions: {
    list: () => ipcRenderer.invoke('extensions:list'),
    chooseFolder: () => ipcRenderer.invoke('extensions:choose-folder'),
    install: (folderPath: string) => ipcRenderer.invoke('extensions:install', folderPath),
    installStore: (extensionId: string) => ipcRenderer.invoke('extensions:install-store', extensionId),
    remove: (extensionId: string) => ipcRenderer.invoke('extensions:remove', extensionId),
    openPopup: (extensionId: string) => ipcRenderer.invoke('extensions:open-popup', extensionId),
  },
  importer: {
    listBrowsers: () => ipcRenderer.invoke('import:list-browsers'),
    scanBrowser: (browserId: string) => ipcRenderer.invoke('import:scan-browser', browserId),
    importBookmarks: (browserId: string, profileName: string) => ipcRenderer.invoke('import:bookmarks', browserId, profileName),
    importHistory: (browserId: string, profileName: string) => ipcRenderer.invoke('import:history', browserId, profileName),
    importBookmarksHtml: () => ipcRenderer.invoke('import:bookmarks-html'),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  },
  shell: {
    openPath: (filePath: string) => ipcRenderer.invoke('shell:open-path', filePath),
    showItem: (filePath: string) => ipcRenderer.invoke('shell:show-item', filePath),
    openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
  },
  dialog: {
    selectFolder: () => ipcRenderer.invoke('dialog:select-folder'),
  },
  downloads: {
    cancel: (id: string) => ipcRenderer.invoke('downloads:cancel', id),
    pause: (id: string) => ipcRenderer.invoke('downloads:pause', id),
    resume: (id: string) => ipcRenderer.invoke('downloads:resume', id),
    defaultPath: () => ipcRenderer.invoke('downloads:default-path'),
    setPath: (next: string) => ipcRenderer.invoke('downloads:set-path', next),
    onStarted: (cb: (data: unknown) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
      ipcRenderer.on('download:started', listener);
      return () => ipcRenderer.removeListener('download:started', listener);
    },
    onProgress: (cb: (data: unknown) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
      ipcRenderer.on('download:progress', listener);
      return () => ipcRenderer.removeListener('download:progress', listener);
    },
    onDone: (cb: (data: unknown) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
      ipcRenderer.on('download:done', listener);
      return () => ipcRenderer.removeListener('download:done', listener);
    },
  },
  onNewTab: (cb: (url: string) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, url: string) => cb(url);
    ipcRenderer.on('browser:new-tab', listener);
    return () => ipcRenderer.removeListener('browser:new-tab', listener);
  },
  onShieldBlocked: (cb: (count: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { count?: number }) => cb(payload?.count ?? 1);
    ipcRenderer.on('shield:blocked', listener);
    return () => ipcRenderer.removeListener('shield:blocked', listener);
  },
  shield: {
    status: () => ipcRenderer.invoke('shield:status'),
    refresh: () => ipcRenderer.invoke('shield:refresh'),
    onStatus: (callback: (status: { state: 'loading' | 'ready' | 'unavailable'; enabled: boolean; level: string; message: string }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, status: Parameters<typeof callback>[0]) => callback(status);
      ipcRenderer.on('shield:status', listener);
      return () => ipcRenderer.removeListener('shield:status', listener);
    },
  },
  setShield: (enabled: boolean, level: string) => ipcRenderer.invoke('shield:set', enabled, level),
  clearSiteData: () => ipcRenderer.invoke('privacy:clear-site-data'),
  updates: {
    check: () => ipcRenderer.invoke('updates:check'),
    install: () => ipcRenderer.invoke('updates:install'),
    onStatus: (cb: (data: unknown) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
      ipcRenderer.on('update:status', listener);
      return () => ipcRenderer.removeListener('update:status', listener);
    },
  },
  permissions: {
    list: () => ipcRenderer.invoke('permissions:list'),
    set: (origin: string, permission: string, allowed: boolean) => ipcRenderer.invoke('permissions:set', origin, permission, allowed),
    respond: (id: string, allow: boolean, remember: boolean) => ipcRenderer.send('permissions:respond', { id, allow, remember }),
    onRequest: (callback: (request: { id: string; origin: string; permissions: string[] }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, request: Parameters<typeof callback>[0]) => callback(request);
      ipcRenderer.on('permissions:request', listener);
      return () => ipcRenderer.removeListener('permissions:request', listener);
    },
  },
  backups: {
    encrypt: (passphrase: string, data: unknown, profileIds: string[]) => ipcRenderer.invoke('backups:encrypt', { passphrase, data, profileIds }),
    restore: (passphrase: string, envelope: unknown) => ipcRenderer.invoke('backups:restore', { passphrase, envelope }),
  },
  passwords: {
    list: () => ipcRenderer.invoke('passwords:list'),
    setEnabled: (enabled: boolean) => ipcRenderer.invoke('passwords:set-enabled', enabled),
    remove: (id: string) => ipcRenderer.invoke('passwords:remove', id),
    clear: () => ipcRenderer.invoke('passwords:clear'),
    onPrompt: (callback: (prompt: { id: string; kind: 'save' | 'autofill'; origin: string; username?: string; usernames?: string[] }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, prompt: Parameters<typeof callback>[0]) => callback(prompt);
      ipcRenderer.on('passwords:prompt', listener);
      return () => ipcRenderer.removeListener('passwords:prompt', listener);
    },
    respond: (id: string, choice: number | null) => ipcRenderer.send('passwords:prompt-response', { id, choice }),
  },
  platform: process.platform,
  isElectron: true,
});
