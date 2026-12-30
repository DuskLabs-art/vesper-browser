import { TabAudioButton } from './TabAudioButton';
import { isElectron } from '../../lib/electronBridge';
import { SlidersHorizontal } from 'lucide-react';
import { TabHoverPreview } from './TabHoverPreview';
import React from 'react';
import { createPortal } from 'react-dom';
import { Plus, ChevronDown, Settings, Download, X, Globe, CircleHelp, Pin, Copy, Check, Search } from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';

export const Sidebar: React.FC<{ onStartTour?: () => void }> = ({ onStartTour }) => {
  const [workspaceMenu, setWorkspaceMenu] = React.useState(false);
  const [workspaceName, setWorkspaceName] = React.useState('');
  const [tabMenu, setTabMenu] = React.useState<string | null>(null);
  const [tabMenuPosition, setTabMenuPosition] = React.useState({ x: 0, y: 0 });
  const [draggedTab, setDraggedTab] = React.useState<string | null>(null);
  const [dropTarget, setDropTarget] = React.useState<string | null>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const {
    sidebarCollapsed,
    tabs,
    activeTabId,
    activeWorkspaceId,
    setSettingsModalOpen,
    createTab,
    setActiveTab,
    closeTab,
    downloads,
    setDownloadsDrawerOpen,
    downloadsDrawerOpen,
    workspaces,
    setActiveWorkspace,
    togglePin,
    duplicateTab,
    moveTab,
    setCommandPaletteOpen,
  } = useBrowserStore();

  const currentTabs = tabs.filter(t => t.workspaceId === activeWorkspaceId)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) ||
      (isElectron() ? (a.groupName || '').localeCompare(b.groupName || '') : 0));
  const activeDownloadsCount = downloads.filter(d => d.state === 'progressing').length || downloads.length;

  React.useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setWorkspaceMenu(false);
      if (!(event.target as Element).closest('[data-tab-menu]')) setTabMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setWorkspaceMenu(false); setTabMenu(null); }
    };
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  const createWorkspace = (event: React.FormEvent) => {
    event.preventDefault();
    const name = workspaceName.trim().slice(0, 32);
    if (!name) return;
    const id = `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    useBrowserStore.setState(state => ({
      workspaces: [...state.workspaces, { id, name, icon: 'Layers', color: '#bd86ff' }],
    }));
    setActiveWorkspace(id);
    setWorkspaceName('');
    setWorkspaceMenu(false);
  };

  const activateTab = (tabId: string) => {
    if (isElectron()) {
      setActiveTab(tabId);
      return;
    }
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => unknown;
    };
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      doc.startViewTransition(() => setActiveTab(tabId));
    } else {
      setActiveTab(tabId);
    }
  };

  if (sidebarCollapsed) return null;

  return (
    <aside className="vesper-sidebar w-[224px] min-w-[224px] max-w-[224px] flex-shrink-0 flex flex-col justify-between p-3 select-none z-40 h-full">
      {/* ── TOP SECTION ── */}
      <div className="flex flex-col min-h-0 flex-1">
        {/* Header: Vesper Actual Grey Monogram + Chevron Dropdown */}
        <div ref={menuRef} data-tour="workspaces" className="relative flex items-center justify-between px-0.5 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 flex items-center justify-center shrink-0">
              <img
                src="./vesper-planet-mono.png"
                alt="Vesper"
                className="w-full h-full object-contain scale-[1.18]"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = './vesper-planet-mono.png';
                }}
              />
            </div>
            <span className="font-semibold text-[13px] tracking-tight text-white leading-tight truncate">Vesper</span>
          </div>
          <div className="flex items-center">
          <button type="button" className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-white/5" title="Search tabs (Ctrl+Shift+A)" aria-label="Search tabs" onClick={() => setCommandPaletteOpen(true, true)}>
            <Search className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors cursor-pointer shrink-0"
            title="Workspace menu"
            aria-label="Workspace menu"
            aria-expanded={workspaceMenu}
            onClick={() => setWorkspaceMenu(!workspaceMenu)}
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          </div>
          {workspaceMenu && <div className="sidebar-workspace-menu">
            <div className="sidebar-menu-heading">Workspaces</div>
            {workspaces.map(workspace => <button key={workspace.id} type="button" onClick={() => {
              setActiveWorkspace(workspace.id); setWorkspaceMenu(false);
            }}>
              <span style={{ color: workspace.color }}>●</span>
              <span className="flex-1 truncate">{workspace.name}</span>
              {workspace.id === activeWorkspaceId && <Check size={14} />}
            </button>)}
            <form onSubmit={createWorkspace}>
              <input aria-label="New workspace name" placeholder="New workspace" value={workspaceName} maxLength={32} onChange={event => setWorkspaceName(event.target.value)} />
              <button type="submit" title="Create workspace"><Plus size={15} /></button>
            </form>
          </div>}
        </div>

        {/* Pinned App Grid: 2 columns, rounded tiles */}
        <div className="grid grid-cols-2 gap-2.5 mb-4">
          {/* Gmail */}
          <button
            type="button"
            onClick={() => createTab('https://mail.google.com', activeWorkspaceId)}
            className="vesper-pinned-app bg-[#2b2540] hover:bg-[#342e4d] h-12 flex items-center justify-center rounded-xl transition-all duration-200 group shadow-sm hover:scale-[1.02] active:scale-95 cursor-pointer border border-white/5"
            title="Open Gmail"
          >
            <svg className="w-5 h-5 transition-transform duration-200 group-hover:scale-110" viewBox="0 0 24 24">
              <path d="M1.5 6.5v12a2 2 0 002 2h2.5v-9l6 4.5 6-4.5v9H20.5a2 2 0 002-2v-12l-10.5 7.875L1.5 6.5z" fill="#4285F4" />
              <path d="M22 4.5a1.5 1.5 0 00-2.25-1.3L12 9 4.25 3.2A1.5 1.5 0 002 4.5v2l10 7.5 10-7.5v-2z" fill="#EA4335" />
              <path d="M20.5 20.5H22v-14l-4 3v11h2.5z" fill="#34A853" />
              <path d="M2 6.5v14h1.5v-11l-3.5-3z" fill="#FBBC05" />
            </svg>
          </button>

          {/* Google */}
          <button
            type="button"
            onClick={() => createTab('https://google.com', activeWorkspaceId)}
            className="vesper-pinned-app bg-[#2b2540] hover:bg-[#342e4d] h-12 flex items-center justify-center rounded-xl transition-all duration-200 group shadow-sm hover:scale-[1.02] active:scale-95 cursor-pointer border border-white/5"
            title="Open Google"
          >
            <svg className="w-5 h-5 transition-transform duration-200 group-hover:scale-110" viewBox="0 0 24 24">
              <path d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.88c2.27-2.09 3.665-5.18 3.665-9.15z" fill="#4285F4" />
              <path d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.76-2.1-6.7-4.93H1.27v3.15C3.25 21.36 7.31 24 12 24z" fill="#34A853" />
              <path d="M5.3 14.27c-.24-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.27C.46 8.2 0 10.04 0 12s.46 3.8 1.27 5.42l4.03-3.15z" fill="#FBBC05" />
              <path d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.64 1.27 6.58l4.03 3.15c.94-2.83 3.58-4.98 6.7-4.98z" fill="#EA4335" />
            </svg>
          </button>
        </div>

        {/* Tab List Section: Generous + New Tab Pill */}
        <button
          type="button"
          data-tour="new-tab"
          onClick={() => createTab('vesper://newtab', activeWorkspaceId)}
          className="vesper-new-tab-action w-full min-h-[40px] py-2 px-3 rounded-lg text-neutral-200 hover:text-white hover:bg-[#2b2540] transition-all duration-150 flex items-center gap-2.5 mb-2 cursor-pointer group active:scale-[0.99]"
        >
          <div className="w-5 h-5 flex items-center justify-center shrink-0">
            <Plus className="w-3.5 h-3.5 text-neutral-300 group-hover:text-purple-300 transition-colors" />
          </div>
          <span className="font-medium text-[13px]">New tab</span>
        </button>

        {/* Scrollable Tabs: Generous, Well-Proportioned Pills (Not Cut Off) */}
        <div data-tour="tab-list" className="flex-1 overflow-y-auto space-y-1 pr-0.5" style={{ scrollbarWidth: 'none' }}>
          {currentTabs.map((tab, index) => {
            const isActive = tab.id === activeTabId;
            const isNewTab = tab.url.startsWith('vesper://newtab');
            let displayTitle = isNewTab ? 'New Tab' : tab.title || 'Untitled';
            if (!isNewTab && displayTitle === tab.url) {
              try {
                displayTitle = new URL(tab.url).hostname.replace('www.', '');
              } catch {
                displayTitle = tab.url;
              }
            }

            const showGroup = isElectron() && tab.groupName &&
              (index === 0 || currentTabs[index - 1].groupName !== tab.groupName || currentTabs[index - 1].pinned !== tab.pinned);
            return (
              <React.Fragment key={tab.id}>
              {showGroup && <div className="px-3 pt-3 pb-1 text-[10px] uppercase tracking-wider text-purple-300">{tab.groupName}</div>}
              <div
                data-tab-menu
                draggable
                onDragStart={() => { setDraggedTab(tab.id); setTabMenu(null); }}
                onDragEnd={() => { setDraggedTab(null); setDropTarget(null); }}
                onDragOver={event => {
                  if (draggedTab && draggedTab !== tab.id) { event.preventDefault(); setDropTarget(tab.id); }
                }}
                onDragLeave={() => setDropTarget(current => current === tab.id ? null : current)}
                onDrop={event => { event.preventDefault(); if (draggedTab) moveTab(draggedTab, tab.id); setDraggedTab(null); setDropTarget(null); }}
                onContextMenu={event => {
                  event.preventDefault();
                  setTabMenuPosition({ x: Math.min(event.clientX, window.innerWidth - 170), y: Math.min(event.clientY, window.innerHeight - 120) });
                  setTabMenu(tabMenu === tab.id ? null : tab.id);
                }}
                role="button"
                tabIndex={0}
                aria-label={`${displayTitle}${isActive ? ', active tab' : ''}`}
                onClick={() => activateTab(tab.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    activateTab(tab.id);
                  }
                }}
                className={`vesper-tab-row group relative min-h-[38px] py-1.5 px-3 rounded-lg flex items-center gap-2.5 cursor-pointer transition-all duration-150 border ${draggedTab === tab.id ? 'is-dragging' : ''} ${dropTarget === tab.id ? 'is-drop-target' : ''} ${
                  isActive
                    ? 'is-active bg-[#33294a] text-white font-medium border-[#57466f] shadow-sm'
                    : 'text-neutral-300 hover:text-white hover:bg-[#2b2540] border-transparent font-normal'
                }`}
              >
                {isElectron() && <TabHoverPreview tab={tab} />}
                {/* Favicon or Globe */}
                {tab.pinned && <Pin className="w-3 h-3 shrink-0 text-purple-300" />}
                {tab.favicon && !isNewTab ? (
                  <img
                    src={tab.favicon}
                    alt=""
                    className="w-4 h-4 rounded shrink-0 object-contain"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <Globe className={`w-4 h-4 shrink-0 ${isActive ? 'text-purple-300' : 'text-neutral-400'}`} />
                )}

                {/* Title with min-w-0 for reliable truncation */}
                <span className="truncate min-w-0 flex-1 text-[13px] leading-snug">
                  {displayTitle}
                </span>

                {/* Right controls: Mute, Close, Active indicator */}
                <div className="flex items-center gap-1 shrink-0 ml-auto">
                  <TabAudioButton tab={tab} />

                  {/* Close Tab Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-neutral-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
                    title="Close tab"
                  >
                    <X className="w-3 h-3" />
                  </button>

                  {/* Active Indicator Pip */}
                  {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_8px_rgba(168,85,247,0.9)] shrink-0" />
                  )}
                </div>
                {tabMenu === tab.id && createPortal(<div data-tab-menu data-reduce-motion={useBrowserStore.getState().settings.reduceMotion} className={`sidebar-tab-menu ${isElectron() ? 'desktop-tab-menu' : ''}`} style={{ left: tabMenuPosition.x, top: tabMenuPosition.y }} onClick={event => event.stopPropagation()}>
                  {isElectron() && <button type="button" onClick={() => {
                    window.dispatchEvent(new CustomEvent('vesper:tools', { detail: tab.id })); setTabMenu(null);
                  }}><SlidersHorizontal size={14} />Organize tab</button>}
                  <button type="button" onClick={() => { togglePin(tab.id); setTabMenu(null); }}><Pin size={14} />{tab.pinned ? 'Unpin tab' : 'Pin tab'}</button>
                  <button type="button" onClick={() => { duplicateTab(tab.id); setTabMenu(null); }}><Copy size={14} />Duplicate tab</button>
                  <button type="button" onClick={() => { closeTab(tab.id); setTabMenu(null); }}><X size={14} />Close tab</button>
                </div>, document.body)}
              </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* ── BOTTOM SECTION: Generous, Premium Pills ── */}
      <div className="pt-3 border-t border-[#312944] space-y-1.5 flex-shrink-0">
        {isElectron() && <button type="button" onClick={() => window.dispatchEvent(new Event('vesper:tools'))}
          className="vesper-utility-action w-full min-h-[40px] hover:bg-[#2b2540] px-3.5 py-2 rounded-lg flex items-center gap-2.5 text-neutral-400 hover:text-white">
          <SlidersHorizontal size={16} /><span className="text-[13px]">Browser tools</span>
        </button>}
        <button
          type="button"
          onClick={onStartTour}
          className="vesper-utility-action w-full min-h-[40px] hover:bg-[#2b2540] px-3.5 py-2 rounded-lg flex items-center gap-2.5 text-sm text-neutral-400 hover:text-white transition-all cursor-pointer group active:scale-[0.99]"
          title="Take the Vesper tour"
        >
          <CircleHelp className="w-4 h-4 text-neutral-400 group-hover:text-purple-300 transition-colors" />
          <span className="font-normal text-[13px]">Quick tour</span>
        </button>
        {/* Downloads Trigger Pill */}
        <button
          type="button"
          data-tour="downloads"
          onClick={() => setDownloadsDrawerOpen(!downloadsDrawerOpen)}
          className="vesper-utility-action sidebar-downloads-button w-full min-h-[42px] px-3.5 py-2 rounded-lg flex items-center justify-between text-sm cursor-pointer transition-all group active:scale-[0.99]"
          title="Downloads (Ctrl+J)"
        >
          <div className="flex items-center gap-2.5 text-neutral-200 group-hover:text-white">
            <Download className="w-4 h-4 text-neutral-400 group-hover:text-purple-300 transition-colors" />
            <span className="font-medium text-[13px]">Downloads</span>
          </div>
          {activeDownloadsCount > 0 && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-neutral-200 font-mono">
            {activeDownloadsCount}
          </span>}
        </button>

        {/* Settings Shortcut Pill */}
        <button
          type="button"
          data-tour="settings"
          onClick={() => setSettingsModalOpen(true)}
          className="vesper-utility-action w-full min-h-[40px] hover:bg-[#2b2540] px-3.5 py-2 rounded-lg flex items-center gap-2.5 text-sm text-neutral-400 hover:text-white transition-all cursor-pointer group active:scale-[0.99]"
          title="Settings (Ctrl+,)"
        >
          <Settings className="w-4 h-4 text-neutral-400 group-hover:text-purple-300 transition-colors" />
          <span className="font-normal text-[13px]">Settings</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
