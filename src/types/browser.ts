export interface Tab {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  isLoading: boolean;
  isMuted: boolean;
  isAudible?: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  crashed?: boolean;
  pinned?: boolean;
  deferred?: boolean;
  groupName?: string;
  sleeping?: boolean;
  volume?: number;
  workspaceId: string;
  lastAccessed: number;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  folderId?: string;
  createdAt: number;
  favicon?: string;
}

export interface BookmarkFolder {
  id: string;
  name: string;
  parentId?: string;
  createdAt: number;
}

export interface DownloadItem {
  id: string;
  fileName: string;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted';
  savePath: string;
  startTime: number;
  completedAt?: number;
  speedBytesPerSec?: number;
}

export interface BrowserSettings {
  autoSleepMinutes?: number;
  defaultSearchEngine: 'google' | 'duckduckgo' | 'brave';
  restoreTabsOnStartup: boolean;
  trackerBlocking: 'standard' | 'strict';
  downloadPath: string;
  sidebarCollapsed: boolean;
  theme: 'vesper-gold' | 'obsidian-violet' | 'vesper-coral' | 'vesper-ocean';
  showQuickLinks: boolean;
  showRecentlyVisited: boolean;
  reduceMotion: boolean;
  sidebarTexture: boolean;
  sidebarMaterial: 'vesper-gold' | 'vesper-plum' | 'original-slate' | 'clear-glass' | 'soft-gradient' | 'solid-color';
  sidebarColor: string;
  windowColor: string;
  adaptiveWindow: boolean;
  colorHarmony: number;
  sidebarLayout: 'classic' | 'compact' | 'cards';
  accentColor: string;
  sidebarOpacity: number;
  grainStrength: number;
  cornerRadius: number;
  uiDensity: 'comfortable' | 'compact';
  showNewTabLogo: boolean;
  showNewTabTagline: boolean;
  showPrivacyStatus: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface BrowserProfile {
  id: string;
  name: string;
  createdAt: number;
}

export interface PinnedApp {
  id: string;
  name: string;
  url: string;
  domain: string;
  favicon?: string;
  badge?: string;
}

export interface ShieldStats {
  blockedRequests: number;
  shieldLevel: 'Strict' | 'Balanced' | 'Permissive';
  enabled: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  avatarUrl?: string;
  initials: string;
  synced: boolean;
  lastSynced: string;
  isGuest: boolean;
}

export interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: 'Tabs' | 'Bookmarks' | 'Actions' | 'Workspaces' | 'System' | 'History';
  shortcut?: string;
  action: () => void;
  iconName?: string;
  favicon?: string;
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  visitedAt: number;
}
