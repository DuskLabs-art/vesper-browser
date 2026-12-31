import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Tab, Bookmark, BookmarkFolder, DownloadItem, BrowserSettings,
  Workspace, PinnedApp, ShieldStats, UserProfile, HistoryItem, BrowserProfile,
} from '../types/browser';
import {
  goBackWebview,
  captureTabPreview,
  forgetTabPreview,
  goForwardWebview,
  muteWebview,
  navigateWebview,
  reloadWebview,
  stopWebview,
} from '../lib/webviewRegistry';
import { cancelDownload, pauseNativeDownload, resumeNativeDownload } from '../lib/electronBridge';
import { canSaveBookmark, resolveNavigation } from '../lib/browserRules';
import { migrateDefaultAppearance, VESPER_GOLD_APPEARANCE } from '../lib/appearanceThemes';

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getFaviconUrl(url: string): string {
  try {
    if (url.startsWith('vesper://')) return '';
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
  } catch {
    return '';
  }
}

export { resolveNavigation as smartNavigate } from '../lib/browserRules';

const DEFAULT_WORKSPACES: Workspace[] = [
  { id: 'ws-personal', name: 'Personal', icon: 'User', color: '#dda563' },
  { id: 'ws-work', name: 'Work', icon: 'Briefcase', color: '#f0c68d' },
  { id: 'ws-design', name: 'Design', icon: 'Palette', color: '#00dce6' },
];

const DEFAULT_PINNED_APPS: PinnedApp[] = [
  { id: 'pin-google', name: 'Google', url: 'https://google.com', domain: 'google.com' },
  { id: 'pin-mail', name: 'Gmail', url: 'https://mail.google.com', domain: 'mail.google.com' },
  { id: 'pin-yt', name: 'YouTube', url: 'https://youtube.com', domain: 'youtube.com' },
  { id: 'pin-chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', domain: 'chatgpt.com' },
  { id: 'pin-maps', name: 'Maps', url: 'https://maps.google.com', domain: 'maps.google.com' },
  { id: 'pin-github', name: 'GitHub', url: 'https://github.com', domain: 'github.com' },
];

interface BrowserStore {
  profiles: BrowserProfile[];
  activeProfileId: string;
  profileSnapshots: Record<string, ProfileSnapshot>;
  tabs: Tab[];
  activeTabId: string;
  splitTabId: string | null;
  splitRatio: number;
  activePane: 'left' | 'right';
  workspaces: Workspace[];
  activeWorkspaceId: string;
  bookmarks: Bookmark[];
  bookmarkFolders: BookmarkFolder[];
  downloads: DownloadItem[];
  pinnedApps: PinnedApp[];
  shieldStats: ShieldStats;
  userProfile: UserProfile;
  settings: BrowserSettings;
  recentlyClosedTabs: Tab[];
  history: HistoryItem[];
  hydrated: boolean;

  sidebarCollapsed: boolean;
  omnibarInput: string;
  isOmnibarFocused: boolean;
  commandPaletteOpen: boolean;
  commandPaletteTabsOnly: boolean;
  downloadsDrawerOpen: boolean;
  settingsModalOpen: boolean;
  certificateModalOpen: boolean;
  findInPageOpen: boolean;
  findQuery: string;
  findMatchCount: number;
  isOfflineForced: boolean;

  createTab: (url?: string, workspaceId?: string) => string;
  closeTab: (tabId: string) => void;
  reopenClosedTab: (tabId?: string) => void;
  setActiveTab: (tabId: string) => void;
  navigateTab: (tabId: string, input: string) => void;
  reloadTab: (tabId: string) => void;
  stopTab: (tabId: string) => void;
  goBack: (tabId: string) => void;
  goForward: (tabId: string) => void;
  cycleTab: (direction: 'next' | 'prev') => void;
  duplicateTab: (tabId: string) => void;
  togglePin: (tabId: string) => void;
  moveTab: (tabId: string, targetId: string) => void;
  toggleMute: (tabId: string) => void;
  updateTabState: (tabId: string, partial: Partial<Tab>) => void;

  toggleSplitView: () => void;
  setSplitRatio: (ratio: number) => void;
  setActivePane: (pane: 'left' | 'right') => void;

  addBookmark: (url: string, title: string, folderId?: string) => void;
  removeBookmark: (id: string) => void;
  createBookmarkFolder: (name: string, parentId?: string) => string | null;
  moveBookmark: (id: string, folderId?: string) => void;
  reorderBookmark: (id: string, targetId: string) => void;
  removeBookmarkFolder: (id: string) => void;
  toggleBookmark: (url: string, title: string) => void;
  isBookmarked: (url: string) => boolean;

  addDownload: (item: Omit<DownloadItem, 'id'> & { id?: string }) => string;
  updateDownload: (id: string, partial: Partial<DownloadItem>) => void;
  removeDownload: (id: string) => void;
  clearCompletedDownloads: () => void;
  pauseDownload: (id: string) => void;
  resumeDownload: (id: string) => void;
  cancelDownload: (id: string) => void;

  setShieldLevel: (level: ShieldStats['shieldLevel']) => void;
  toggleShield: () => void;
  incrementShieldStats: (blockedRequests?: number) => void;

  setUserProfile: (profile: Partial<UserProfile>) => void;
  setActiveWorkspace: (workspaceId: string) => void;
  addQuickLink: (name: string, url: string) => string | null;
  updateQuickLink: (id: string, name: string, url: string) => boolean;
  removeQuickLink: (id: string) => void;
  moveQuickLink: (id: string, direction: -1 | 1) => void;

  addHistoryItem: (item: Omit<HistoryItem, 'id'>) => void;
  clearHistory: () => void;

  toggleSidebar: () => void;
  updateSettings: (partial: Partial<BrowserSettings>) => void;
  setOmnibarInput: (val: string) => void;
  setIsOmnibarFocused: (focused: boolean) => void;
  setCommandPaletteOpen: (open: boolean, tabsOnly?: boolean) => void;
  setDownloadsDrawerOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setCertificateModalOpen: (open: boolean) => void;
  setFindInPageOpen: (open: boolean) => void;
  setFindQuery: (query: string) => void;
  toggleOfflineForced: () => void;
  ensureActiveTab: () => void;
  createProfile: (name: string) => BrowserProfile | null;
  switchProfile: (profileId: string) => void;
  restoreProfile: (profileId: string) => void;
}

interface ProfileSnapshot {
  tabs: Tab[];
  activeTabId: string;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  bookmarks: Bookmark[];
  bookmarkFolders: BookmarkFolder[];
  recentlyClosedTabs: Tab[];
  history: HistoryItem[];
  downloads: DownloadItem[];
  userProfile: UserProfile;
}

function captureProfile(state: Pick<BrowserStore, keyof ProfileSnapshot>): ProfileSnapshot {
  return {
    tabs: state.tabs,
    activeTabId: state.activeTabId,
    workspaces: state.workspaces,
    activeWorkspaceId: state.activeWorkspaceId,
    bookmarks: state.bookmarks,
    bookmarkFolders: state.bookmarkFolders,
    recentlyClosedTabs: state.recentlyClosedTabs,
    history: state.history,
    downloads: state.downloads,
    userProfile: state.userProfile,
  };
}

function emptyProfile(name: string, id: string): ProfileSnapshot {
  const workspaceId = `${id}-personal`;
  const initial = name.trim().slice(0, 1).toUpperCase() || 'G';
  return {
    tabs: [], activeTabId: '',
    workspaces: [{ id: workspaceId, name: 'Personal', icon: 'User', color: '#dda563' }],
    activeWorkspaceId: workspaceId,
    bookmarks: [], bookmarkFolders: [], recentlyClosedTabs: [], history: [], downloads: [],
    userProfile: { name, email: '', initials: initial, synced: false, lastSynced: 'Never', isGuest: true },
  };
}

export const useBrowserStore = create<BrowserStore>()(
  persist(
    (set, get) => ({
      profiles: [{ id: 'default', name: 'Personal', createdAt: Date.now() }],
      activeProfileId: 'default',
      profileSnapshots: {},
      tabs: [],
      activeTabId: '',
      splitTabId: null,
      splitRatio: 0.5,
      activePane: 'left',
      workspaces: DEFAULT_WORKSPACES,
      activeWorkspaceId: 'ws-personal',
      bookmarks: [],
      bookmarkFolders: [],
      downloads: [],
      pinnedApps: DEFAULT_PINNED_APPS,
      shieldStats: {
        blockedRequests: 0,
        shieldLevel: 'Strict',
        enabled: true,
      },
      userProfile: {
        name: 'Guest',
        email: '',
        initials: 'G',
        synced: false,
        lastSynced: 'Never',
        isGuest: true,
      },
      settings: {
        defaultSearchEngine: 'google',
        restoreTabsOnStartup: true,
        trackerBlocking: 'standard',
        downloadPath: '',
        sidebarCollapsed: false,
        ...VESPER_GOLD_APPEARANCE,
        showQuickLinks: true,
        showRecentlyVisited: true,
        reduceMotion: false,
        sidebarTexture: true,
        colorHarmony: 0,
        sidebarLayout: 'classic',
        sidebarOpacity: 72,
        grainStrength: 30,
        cornerRadius: 10,
        uiDensity: 'comfortable',
        showNewTabLogo: true,
        showNewTabTagline: true,
        showPrivacyStatus: true,
      },
      recentlyClosedTabs: [],
      history: [],
      hydrated: false,
      sidebarCollapsed: false,
      omnibarInput: '',
      isOmnibarFocused: false,
      commandPaletteOpen: false,
      commandPaletteTabsOnly: false,
      downloadsDrawerOpen: false,
      settingsModalOpen: false,
      certificateModalOpen: false,
      findInPageOpen: false,
      findQuery: '',
      findMatchCount: 0,
      isOfflineForced: false,

      createTab: (url = 'vesper://newtab', workspaceId) => {
        const id = `tab-${generateId()}`;
        const wsId = workspaceId ?? get().activeWorkspaceId;
        const resolvedUrl = url;
        const newTab: Tab = {
          id,
          url: resolvedUrl,
          title: resolvedUrl.startsWith('vesper://') ? 'New Tab' : resolvedUrl,
          favicon: getFaviconUrl(resolvedUrl),
          isLoading: !resolvedUrl.startsWith('vesper://'),
          isMuted: false,
          canGoBack: false,
          canGoForward: false,
          pinned: false,
          workspaceId: wsId,
          lastAccessed: Date.now(),
        };
        set(s => ({
          tabs: [...s.tabs, newTab],
          activeTabId: id,
          omnibarInput: resolvedUrl.startsWith('vesper://') ? '' : resolvedUrl,
          isOmnibarFocused: resolvedUrl === 'vesper://newtab',
        }));
        return id;
      },

      closeTab: (tabId) => {
        const { tabs, activeTabId, splitTabId, recentlyClosedTabs, activeWorkspaceId } = get();
        const tab = tabs.find(t => t.id === tabId);
        if (!tab) return;
        forgetTabPreview(tabId);

        const remaining = tabs.filter(t => t.id !== tabId);
        const updatedClosed = [tab, ...recentlyClosedTabs].slice(0, 20);
        let nextActiveId = activeTabId;
        let nextSplitId = splitTabId === tabId ? null : splitTabId;

        if (activeTabId === tabId) {
          const wsTabs = remaining.filter(t => t.workspaceId === activeWorkspaceId);
          nextActiveId = wsTabs.length > 0 ? wsTabs[wsTabs.length - 1].id : remaining[0]?.id ?? '';
        }

        const nextTab = remaining.find(t => t.id === nextActiveId);
        set({
          tabs: remaining.map(t => t.id === nextActiveId ? { ...t, deferred: false, sleeping: false, lastAccessed: Date.now() } : t),
          activeTabId: nextActiveId,
          splitTabId: nextSplitId,
          recentlyClosedTabs: updatedClosed,
          omnibarInput: nextTab ? (nextTab.url.startsWith('vesper://') ? '' : nextTab.url) : '',
        });

        const wsLeft = remaining.filter(t => t.workspaceId === activeWorkspaceId);
        if (wsLeft.length === 0) {
          get().createTab('vesper://newtab', activeWorkspaceId);
        }
      },

      reopenClosedTab: (tabId) => {
        const { recentlyClosedTabs } = get();
        if (recentlyClosedTabs.length === 0) return;
        const tab = tabId ? recentlyClosedTabs.find(t => t.id === tabId) : recentlyClosedTabs[0];
        if (!tab) return;
        const rest = recentlyClosedTabs.filter(t => t.id !== tab.id);
        set(s => ({
          tabs: [...s.tabs, { ...tab, deferred: false, sleeping: false, lastAccessed: Date.now(), isLoading: !tab.url.startsWith('vesper://') }],
          activeTabId: tab.id,
          activeWorkspaceId: tab.workspaceId,
          recentlyClosedTabs: rest,
          omnibarInput: tab.url.startsWith('vesper://') ? '' : tab.url,
        }));
      },

      setActiveTab: (tabId) => {
        const tab = get().tabs.find(t => t.id === tabId);
        if (!tab) return;
        if (get().activeTabId !== tabId) void captureTabPreview(get().activeTabId);
        set({
          activeTabId: tabId,
          activeWorkspaceId: tab.workspaceId,
          omnibarInput: tab.url.startsWith('vesper://') ? '' : tab.url,
          activePane: 'left',
          tabs: get().tabs.map(t => t.id === tabId ? { ...t, deferred: false, sleeping: false, lastAccessed: Date.now() } : t),
        });
      },

      navigateTab: (tabId, input) => {
        const { settings } = get();
        const url = resolveNavigation(input, settings.defaultSearchEngine);
        set(s => ({
          tabs: s.tabs.map(t => t.id !== tabId ? t : {
            ...t,
            url,
            title: url.startsWith('vesper://') ? (
              url.includes('bookmarks') ? 'Bookmarks' :
                url.includes('history') ? 'History' :
                  url.includes('downloads') ? 'Downloads' : 'New Tab'
            ) : url,
            favicon: getFaviconUrl(url),
            isLoading: !url.startsWith('vesper://'),
            lastAccessed: Date.now(),
          }),
          omnibarInput: url.startsWith('vesper://') ? '' : url,
        }));
        if (!url.startsWith('vesper://')) {
          navigateWebview(tabId, url);
        }
      },

      reloadTab: (tabId) => {
        const tab = get().tabs.find(t => t.id === tabId);
        if (!tab || tab.url.startsWith('vesper://')) return;
        set(s => ({
          tabs: s.tabs.map(t => t.id !== tabId ? t : { ...t, isLoading: true, crashed: false }),
        }));
        reloadWebview(tabId);
      },

      stopTab: (tabId) => {
        stopWebview(tabId);
        set(s => ({
          tabs: s.tabs.map(t => t.id !== tabId ? t : { ...t, isLoading: false }),
        }));
      },

      goBack: (tabId) => {
        const tab = get().tabs.find(t => t.id === tabId);
        if (!tab || !tab.canGoBack) return;
        goBackWebview(tabId);
      },

      goForward: (tabId) => {
        const tab = get().tabs.find(t => t.id === tabId);
        if (!tab || !tab.canGoForward) return;
        goForwardWebview(tabId);
      },

      cycleTab: (direction) => {
        const { tabs, activeTabId, activeWorkspaceId } = get();
        const wsTabs = tabs.filter(t => t.workspaceId === activeWorkspaceId);
        if (wsTabs.length <= 1) return;
        const idx = wsTabs.findIndex(t => t.id === activeTabId);
        const next = direction === 'next'
          ? (idx + 1) % wsTabs.length
          : (idx - 1 + wsTabs.length) % wsTabs.length;
        get().setActiveTab(wsTabs[next].id);
      },

      duplicateTab: (tabId) => {
        const tab = get().tabs.find(t => t.id === tabId);
        if (!tab) return;
        get().createTab(tab.url, tab.workspaceId);
      },

      togglePin: (tabId) => {
        set(s => ({
          tabs: s.tabs.map(t => t.id !== tabId ? t : { ...t, pinned: !t.pinned }),
        }));
      },

      moveTab: (tabId, targetId) => set(state => {
        const from = state.tabs.findIndex(tab => tab.id === tabId);
        const to = state.tabs.findIndex(tab => tab.id === targetId);
        if (from < 0 || to < 0 || from === to) return state;
        const source = state.tabs[from];
        const target = state.tabs[to];
        if (source.workspaceId !== target.workspaceId || !!source.pinned !== !!target.pinned) return state;
        const tabs = [...state.tabs];
        tabs.splice(from, 1);
        tabs.splice(to, 0, source);
        return { tabs };
      }),

      toggleMute: (tabId) => {
        const tab = get().tabs.find(t => t.id === tabId);
        if (!tab) return;
        const muted = !tab.isMuted;
        muteWebview(tabId, muted);
        set(s => ({
          tabs: s.tabs.map(t => t.id !== tabId ? t : { ...t, isMuted: muted }),
        }));
      },

      updateTabState: (tabId, partial) => {
        set(s => ({
          tabs: s.tabs.map(t => t.id !== tabId ? t : { ...t, ...partial }),
        }));
        if (partial.url && get().activeTabId === tabId) {
          const url = partial.url;
          set({ omnibarInput: url.startsWith('vesper://') ? '' : url });
        }
      },

      toggleSplitView: () => {
        const { splitTabId, tabs, activeTabId, activeWorkspaceId } = get();
        if (splitTabId) {
          set({ splitTabId: null });
        } else {
          const others = tabs.filter(t => t.workspaceId === activeWorkspaceId && t.id !== activeTabId);
          if (others.length > 0) {
            set({ splitTabId: others[0].id, activePane: 'right' });
          } else {
            const newId = get().createTab('vesper://newtab', activeWorkspaceId);
            set({ splitTabId: newId, activePane: 'right' });
          }
        }
      },

      setSplitRatio: (ratio) => set({ splitRatio: Math.min(0.8, Math.max(0.2, ratio)) }),

      setActivePane: (pane) => {
        const { activeTabId, splitTabId, tabs } = get();
        const targetId = pane === 'left' ? activeTabId : splitTabId;
        const tab = tabs.find(t => t.id === targetId);
        set({
          activePane: pane,
          omnibarInput: tab ? (tab.url.startsWith('vesper://') ? '' : tab.url) : get().omnibarInput,
        });
      },

      addBookmark: (url, title, folderId) => {
        if (!canSaveBookmark(get().bookmarks, url)) return;
        const item: Bookmark = { id: generateId(), url, title, folderId, createdAt: Date.now(), favicon: getFaviconUrl(url) };
        set(s => ({ bookmarks: [...s.bookmarks, item] }));
      },

      removeBookmark: (id) => {
        set(s => ({ bookmarks: s.bookmarks.filter(b => b.id !== id) }));
      },

      createBookmarkFolder: (name, parentId) => {
        const trimmed = name.trim().slice(0, 80);
        if (!trimmed) return null;
        const id = `folder-${generateId()}`;
        set(s => ({
          bookmarkFolders: [...s.bookmarkFolders, { id, name: trimmed, parentId, createdAt: Date.now() }],
        }));
        return id;
      },

      moveBookmark: (id, folderId) => {
        set(s => ({ bookmarks: s.bookmarks.map(b => b.id === id ? { ...b, folderId } : b) }));
      },

      reorderBookmark: (id, targetId) => set(state => {
        const from = state.bookmarks.findIndex(item => item.id === id);
        const to = state.bookmarks.findIndex(item => item.id === targetId);
        if (from < 0 || to < 0 || from === to) return state;
        const bookmarks = [...state.bookmarks];
        const [item] = bookmarks.splice(from, 1);
        bookmarks.splice(to, 0, item);
        return { bookmarks };
      }),

      removeBookmarkFolder: (id) => {
        set(s => ({
          bookmarkFolders: s.bookmarkFolders.filter(folder => folder.id !== id),
          bookmarks: s.bookmarks.map(bookmark => bookmark.folderId === id ? { ...bookmark, folderId: undefined } : bookmark),
        }));
      },

      toggleBookmark: (url, title) => {
        const existing = get().bookmarks.find(b => b.url === url);
        if (existing) get().removeBookmark(existing.id);
        else get().addBookmark(url, title);
      },

      isBookmarked: (url) => get().bookmarks.some(b => b.url === url),

      addDownload: (item) => {
        const id = item.id ?? generateId();
        const { id: _ignored, ...rest } = { id, ...item };
        void _ignored;
        set(s => {
          if (s.downloads.some(d => d.id === id)) {
            return { downloads: s.downloads.map(d => d.id === id ? { ...d, ...rest, id } : d) };
          }
          return { downloads: [{ id, ...rest }, ...s.downloads] };
        });
        return id;
      },

      updateDownload: (id, partial) => {
        set(s => ({ downloads: s.downloads.map(d => d.id !== id ? d : { ...d, ...partial }) }));
      },

      removeDownload: (id) => {
        set(s => ({ downloads: s.downloads.filter(d => d.id !== id) }));
      },

      clearCompletedDownloads: () => {
        set(s => ({ downloads: s.downloads.filter(d => d.state === 'progressing' || d.state === 'paused') }));
      },

      pauseDownload: (id) => {
        void pauseNativeDownload(id).then(() => get().updateDownload(id, { state: 'paused' })).catch(console.error);
      },

      resumeDownload: (id) => {
        void resumeNativeDownload(id).then(() => get().updateDownload(id, { state: 'progressing' })).catch(console.error);
      },

      cancelDownload: (id) => {
        void cancelDownload(id).then(() => get().removeDownload(id)).catch(console.error);
      },

      setShieldLevel: (shieldLevel) => {
        set(s => ({ shieldStats: { ...s.shieldStats, shieldLevel } }));
      },

      toggleShield: () => {
        set(s => ({ shieldStats: { ...s.shieldStats, enabled: !s.shieldStats.enabled } }));
      },

      incrementShieldStats: (blockedRequests = 0) => {
        set(s => ({
          shieldStats: {
            ...s.shieldStats,
            blockedRequests: s.shieldStats.blockedRequests + blockedRequests,
          },
        }));
      },

      setUserProfile: (profile) => {
        set(s => ({ userProfile: { ...s.userProfile, ...profile } }));
      },

      setActiveWorkspace: (workspaceId) => {
        const { workspaces, tabs } = get();
        if (!workspaces.find(w => w.id === workspaceId)) return;
        const wsTabs = tabs.filter(t => t.workspaceId === workspaceId);
        if (wsTabs.length === 0) {
          set({ activeWorkspaceId: workspaceId });
          get().createTab('vesper://newtab', workspaceId);
          return;
        }
        get().setActiveTab(wsTabs[0].id);
      },

      addQuickLink: (name, rawUrl) => {
        const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, 32);
        let url: URL;
        try { url = new URL(rawUrl); } catch { return null; }
        if (!cleanName || !['http:', 'https:'].includes(url.protocol) || get().pinnedApps.some(app => app.url === url.href)) return null;
        const id = `quick-${generateId()}`;
        const domain = url.hostname.replace(/^www\./, '');
        set(state => ({ pinnedApps: [...state.pinnedApps, { id, name: cleanName, url: url.href, domain }] }));
        return id;
      },

      updateQuickLink: (id, name, rawUrl) => {
        const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, 32);
        let url: URL;
        try { url = new URL(rawUrl); } catch { return false; }
        const links = get().pinnedApps;
        if (!cleanName || !['http:', 'https:'].includes(url.protocol) || links.some(app => app.id !== id && app.url === url.href)) return false;
        set(state => ({ pinnedApps: state.pinnedApps.map(app => app.id === id ? { ...app, name: cleanName, url: url.href, domain: url.hostname.replace(/^www\./, '') } : app) }));
        return true;
      },

      removeQuickLink: (id) => set(state => ({ pinnedApps: state.pinnedApps.filter(app => app.id !== id) })),

      moveQuickLink: (id, direction) => set(state => {
        const index = state.pinnedApps.findIndex(app => app.id === id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= state.pinnedApps.length) return state;
        const pinnedApps = [...state.pinnedApps];
        [pinnedApps[index], pinnedApps[target]] = [pinnedApps[target], pinnedApps[index]];
        return { pinnedApps };
      }),

      addHistoryItem: (item) => {
        const entry: HistoryItem = { id: generateId(), ...item };
        set(s => {
          const withoutDup = s.history.filter(h => h.url !== item.url);
          return { history: [entry, ...withoutDup].slice(0, 2000) };
        });
      },

      clearHistory: () => set({ history: [] }),

      toggleSidebar: () => set(s => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      updateSettings: (partial) => set(s => ({ settings: { ...s.settings, ...partial } })),
      setOmnibarInput: (val) => set({ omnibarInput: val }),
      setIsOmnibarFocused: (focused) => set({ isOmnibarFocused: focused }),
      setCommandPaletteOpen: (open, tabsOnly = false) => set({ commandPaletteOpen: open, commandPaletteTabsOnly: tabsOnly }),
      setDownloadsDrawerOpen: (open) => set({ downloadsDrawerOpen: open }),
      setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
      setCertificateModalOpen: (open) => set({ certificateModalOpen: open }),
      setFindInPageOpen: (open) => set({ findInPageOpen: open }),
      setFindQuery: (findQuery) => set({ findQuery }),
      toggleOfflineForced: () => set(s => ({ isOfflineForced: !s.isOfflineForced })),
      ensureActiveTab: () => {
        const { tabs, activeWorkspaceId, activeTabId } = get();
        if (tabs.length === 0) {
          get().createTab('vesper://newtab', activeWorkspaceId);
        } else if (!tabs.some(tab => tab.id === activeTabId)) {
          const next = tabs.find(tab => tab.workspaceId === activeWorkspaceId) ?? tabs[0];
          get().setActiveTab(next.id);
        }
      },
      createProfile: (name) => {
        const normalizedName = name.trim().replace(/\s+/g, ' ').slice(0, 32);
        if (!normalizedName) return null;
        const profile: BrowserProfile = { id: `profile-${generateId()}`, name: normalizedName, createdAt: Date.now() };
        set((state) => {
          const snapshots = { ...state.profileSnapshots, [state.activeProfileId]: captureProfile(state) };
          const blank = emptyProfile(profile.name, profile.id);
          return {
            profiles: [...state.profiles, profile],
            activeProfileId: profile.id,
            profileSnapshots: snapshots,
            ...blank,
            splitTabId: null,
            activePane: 'left',
            omnibarInput: '',
          };
        });
        return profile;
      },
      switchProfile: (profileId) => {
        set((state) => {
          if (state.activeProfileId === profileId || !state.profiles.some(profile => profile.id === profileId)) return state;
          const snapshots = { ...state.profileSnapshots, [state.activeProfileId]: captureProfile(state) };
          const profile = state.profiles.find(candidate => candidate.id === profileId)!;
          const target = snapshots[profileId] ?? emptyProfile(profile.name, profile.id);
          const active = target.tabs.find(tab => tab.id === target.activeTabId);
          return {
            ...target,
            activeProfileId: profileId,
            profileSnapshots: snapshots,
            splitTabId: null,
            activePane: 'left',
            omnibarInput: active && !active.url.startsWith('vesper://') ? active.url : '',
          };
        });
      },
      restoreProfile: (profileId) => {
        const state = get();
        if (state.profiles.some(profile => profile.id === profileId)) {
          get().switchProfile(profileId);
          return;
        }
        if (profileId === 'default') return;
        const profile: BrowserProfile = { id: profileId, name: `Profile ${state.profiles.length + 1}`, createdAt: Date.now() };
        set((current) => {
          const snapshots = { ...current.profileSnapshots, [current.activeProfileId]: captureProfile(current) };
          return {
            profiles: [...current.profiles, profile],
            activeProfileId: profile.id,
            profileSnapshots: snapshots,
            ...emptyProfile(profile.name, profile.id),
            splitTabId: null,
            activePane: 'left',
            omnibarInput: '',
          };
        });
      },
    }),
    {
      name: 'vesper-browser-state',
      partialize: (s) => ({
        profiles: s.profiles,
        activeProfileId: s.activeProfileId,
        profileSnapshots: s.profileSnapshots,
        downloads: s.downloads,
        tabs: s.tabs.map(t => ({ ...t, isLoading: false, crashed: false })),
        activeTabId: s.activeTabId,
        workspaces: s.workspaces,
        activeWorkspaceId: s.activeWorkspaceId,
        bookmarks: s.bookmarks,
        bookmarkFolders: s.bookmarkFolders,
        pinnedApps: s.pinnedApps,
        shieldStats: s.shieldStats,
        userProfile: s.userProfile,
        settings: s.settings,
        recentlyClosedTabs: s.recentlyClosedTabs,
        history: s.history,
        sidebarCollapsed: s.sidebarCollapsed,
      }),
      onRehydrateStorage: () => (state) => {
        // Zustand can hydrate while this store is still being constructed.
        // Wait until the store exists before persisting the migrated state.
        queueMicrotask(() => {
        // Older Vesper versions persisted cancelled downloads as paused entries.
        // Discard that legacy list once, including entries in other profiles.
        const needsDownloadMigration = !localStorage.getItem('vesper_download_history_v3');
        if (!state) {
          useBrowserStore.setState({ hydrated: true });
          localStorage.setItem('vesper_download_history_v3', '1');
          return;
        }
        const onboardingDone = typeof window !== 'undefined' && localStorage.getItem('vesper_onboarding_done');
        if (!onboardingDone || !state.settings.restoreTabsOnStartup) {
          state.tabs = [];
          state.activeTabId = '';
        } else {
          state.tabs = state.tabs.map(t => ({
            ...t, isLoading: false, crashed: false,
            deferred: t.id !== state.activeTabId && /^https?:\/\//i.test(t.url),
          }));
        }
        state.settings = migrateDefaultAppearance({
          ...useBrowserStore.getState().settings,
          ...state.settings,
          sidebarMaterial: state.settings.sidebarMaterial ?? (state.settings.theme === 'obsidian-violet' ? 'vesper-plum' : 'vesper-gold'),
          sidebarColor: state.settings.sidebarColor ?? (state.settings.sidebarMaterial === 'original-slate' ? '#555865' : state.settings.theme === 'obsidian-violet' ? '#2e223e' : '#25282a'),
          windowColor: state.settings.windowColor ?? '',
          adaptiveWindow: state.settings.adaptiveWindow ?? !state.settings.windowColor,
          colorHarmony: state.settings.colorHarmony === 75 ? 0 : state.settings.colorHarmony ?? 0,
          sidebarLayout: state.settings.sidebarLayout ?? 'classic',
          accentColor: state.settings.accentColor ?? (state.settings.theme === 'obsidian-violet' ? '#bd86ff' : '#dda563'),
          sidebarOpacity: state.settings.sidebarOpacity ?? 72,
          grainStrength: state.settings.grainStrength ?? 30,
          cornerRadius: state.settings.cornerRadius ?? 10,
          uiDensity: state.settings.uiDensity ?? 'comfortable',
          showNewTabLogo: state.settings.showNewTabLogo ?? true,
          showNewTabTagline: state.settings.showNewTabTagline ?? true,
          showPrivacyStatus: state.settings.showPrivacyStatus ?? true,
        });
        const legacyShieldStats = state.shieldStats as (ShieldStats & {
          trackersBlocked?: number;
          adsBlocked?: number;
        }) | undefined;
        const legacyTotal = (legacyShieldStats?.trackersBlocked ?? 0) + (legacyShieldStats?.adsBlocked ?? 0);
        state.shieldStats = {
          blockedRequests: Math.max(0, Number(legacyShieldStats?.blockedRequests ?? legacyTotal) || 0),
          shieldLevel: legacyShieldStats?.shieldLevel === 'Balanced' || legacyShieldStats?.shieldLevel === 'Permissive'
            ? legacyShieldStats.shieldLevel : 'Strict',
          enabled: legacyShieldStats?.enabled !== false,
        };
        const freshInstallId = window.electronAPI?.setup?.freshInstallId;
        const freshInstall = Boolean(freshInstallId &&
          localStorage.getItem('vesper_downloads_reset_install') !== freshInstallId);
        const clearDownloadHistory = needsDownloadMigration || freshInstall;
        if (freshInstall) localStorage.setItem('vesper_downloads_reset_install', freshInstallId!);
        const restoreDownloads = (items: DownloadItem[]): DownloadItem[] => clearDownloadHistory ? [] :
          items.filter(item => item.state !== 'cancelled').map(item => item.state === 'progressing' || item.state === 'paused'
            ? { ...item, state: 'interrupted' } : item);
        state.downloads = restoreDownloads(state.downloads);
        state.profileSnapshots = Object.fromEntries(Object.entries(state.profileSnapshots).map(([profileId, snapshot]) => [
          profileId,
          { ...snapshot, downloads: restoreDownloads(snapshot.downloads) },
        ]));
        useBrowserStore.setState({ ...state, hydrated: true });
        if (needsDownloadMigration) localStorage.setItem('vesper_download_history_v3', '1');
        });
      },
    },
  ),
);
