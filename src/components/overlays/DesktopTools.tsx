import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, SlidersHorizontal, X } from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';
import { isElectron } from '../../lib/electronBridge';
import { captureTabPreview, readTabArticle, setTabVolume } from '../../lib/webviewRegistry';
import { defaultShortcuts, readShortcuts, shortcutFromEvent, shortcutLabels, type ShortcutAction } from '../../lib/desktopTools';

const actions = Object.keys(defaultShortcuts) as ShortcutAction[];

export function DesktopTools() {
  const [panel, setPanel] = useState<'tools' | 'reader' | null>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const [section, setSection] = useState<'tabs' | 'shortcuts'>('tabs');
  const [shortcuts, setShortcuts] = useState(readShortcuts);
  const [recording, setRecording] = useState<ShortcutAction | null>(null);
  const [message, setMessage] = useState('');
  const [article, setArticle] = useState<{ title: string; paragraphs: string[] } | null>(null);
  const [tabChoice, setTabChoice] = useState('');
  const [groupName, setGroupName] = useState('');
  const [fontSize, setFontSize] = useState(19);
  const [backupStatus, setBackupStatus] = useState('');
  const [backupMode, setBackupMode] = useState<'export' | 'restore' | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPassphraseConfirm, setBackupPassphraseConfirm] = useState('');
  const recordRef = useRef<ShortcutAction | null>(null);
  recordRef.current = recording;
  const store = useBrowserStore();
  const tab = store.tabs.find(t => t.id === tabChoice) || store.tabs.find(t => t.id === store.activeTabId);
  const closePanel = useCallback(() => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    if (useBrowserStore.getState().settings.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPanel(null); setRecording(null); setClosing(false); return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setPanel(null); setRecording(null); setClosing(false); closeTimer.current = null;
    }, 160);
  }, []);
  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null; setClosing(false);
  }, []);
  const exportBackup = async (passphrase: string) => {
    try {
      const state = useBrowserStore.getState();
      const permissions = await window.electronAPI!.permissions.list();
      const data = {
        profiles: state.profiles, activeProfileId: state.activeProfileId, profileSnapshots: state.profileSnapshots,
        tabs: state.tabs, activeTabId: state.activeTabId, workspaces: state.workspaces,
        activeWorkspaceId: state.activeWorkspaceId, bookmarks: state.bookmarks,
        bookmarkFolders: state.bookmarkFolders, pinnedApps: state.pinnedApps,
        settings: state.settings, recentlyClosedTabs: state.recentlyClosedTabs,
        history: state.history, permissions,
      };
      const encrypted = await window.electronAPI!.backups.encrypt(passphrase, data, state.profiles.map(profile => profile.id));
      const blob = new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url;
      link.download = `vesper-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setBackupMode(null); setBackupPassphrase(''); setBackupPassphraseConfirm('');
      setBackupStatus('Encrypted backup downloaded. It includes saved passwords and cookies. Keep the passphrase safe because Vesper cannot recover it.');
    } catch (error) { setBackupStatus(error instanceof Error ? error.message : 'Could not create a backup.'); }
  };
  const importBackup = async (file: File | undefined, passphrase: string) => {
    if (!file) return;
    try {
      if (file.size > 150 * 1024 * 1024) throw new Error('Backup is larger than 150 MB.');
      const envelope = JSON.parse(await file.text()) as unknown;
      const restored = await window.electronAPI!.backups.restore(passphrase, envelope);
      const data = restored.data as Record<string, unknown>;
      const arrayKeys = ['profiles', 'tabs', 'workspaces', 'bookmarks', 'bookmarkFolders', 'pinnedApps', 'recentlyClosedTabs', 'history'] as const;
      if (!data || arrayKeys.some(key => !Array.isArray(data[key]))) throw new Error('The decrypted backup is incomplete.');
      const tabs = (data.tabs as Array<{ url?: unknown }>).filter(tab => typeof tab.url === 'string' && (/^https?:\/\//i.test(tab.url) || tab.url.startsWith('vesper://')))
        .map(tab => ({ ...tab, isLoading: false, crashed: false, deferred: true }));
      const restoredActive = tabs.some(tab => (tab as { id?: unknown }).id === data.activeTabId)
        ? String(data.activeTabId) : String((tabs[0] as { id?: unknown } | undefined)?.id || '');
      useBrowserStore.setState({
        profiles: data.profiles as typeof store.profiles, activeProfileId: String(data.activeProfileId || 'default'), profileSnapshots: (data.profileSnapshots || {}) as typeof store.profileSnapshots,
        tabs: tabs as typeof store.tabs, activeTabId: restoredActive,
        workspaces: data.workspaces as typeof store.workspaces, activeWorkspaceId: String(data.activeWorkspaceId || ''),
        bookmarks: data.bookmarks as typeof store.bookmarks, bookmarkFolders: data.bookmarkFolders as typeof store.bookmarkFolders,
        pinnedApps: data.pinnedApps as typeof store.pinnedApps, settings: { ...store.settings, ...(data.settings as object) },
        recentlyClosedTabs: data.recentlyClosedTabs as typeof store.recentlyClosedTabs,
        history: data.history as typeof store.history, splitTabId: null, activePane: 'left',
      });
      setBackupMode(null); setBackupPassphrase(''); setBackupPassphraseConfirm('');
      setBackupStatus(`Backup restored with ${restored.restoredPasswords} saved passwords and ${restored.restoredCookies} cookies. Open tabs will reload with the restored session.`);
    } catch (error) { setBackupStatus(error instanceof Error ? error.message : 'Could not restore that backup.'); }
  };

  useEffect(() => {
    if (!isElectron()) return;
    const api = window.electronAPI!.shortcuts;
    const extra = ['Ctrl+/', 'Ctrl+Shift+I', 'F5', 'Ctrl+=', 'Ctrl++', 'Ctrl+-', 'Ctrl+0'];
    api.configure([...Object.values(shortcuts), ...extra]);
    return api.onPressed(input => {
      window.dispatchEvent(new KeyboardEvent('keydown', { ...input, bubbles: true, cancelable: true }));
    });
  }, [shortcuts]);

  useEffect(() => {
    if (!isElectron()) return;
    const open = (event: Event) => {
      cancelClose();
      const id = event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : '';
      setMessage(''); setTabChoice(id); setSection('tabs'); setPanel('tools');
    };
    const reader = () => {
      cancelClose();
      const state = useBrowserStore.getState();
      const id = state.activePane === 'right' ? state.splitTabId || state.activeTabId : state.activeTabId;
      setArticle(null); setMessage('Loading article…'); setPanel('reader');
      void readTabArticle(id).then(result => {
        setArticle(result);
        setMessage(result ? '' : 'No readable article was found on this page.');
      });
    };
    const keys = (event: KeyboardEvent) => {
      if (recordRef.current) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.key === 'Escape') { setRecording(null); return; }
        const chord = shortcutFromEvent(event);
        if (!chord || !(event.ctrlKey || event.altKey || event.metaKey)) return;
        const current = readShortcuts();
        const action = recordRef.current;
        if (actions.some(a => a !== action && current[a] === chord)) {
          setMessage('That shortcut is already assigned.'); return;
        }
        const next = { ...current, [action]: chord };
        localStorage.setItem('vesper_desktop_shortcuts', JSON.stringify(next));
        setShortcuts(next); setRecording(null); setMessage('Shortcut saved.'); return;
      }
      if (event.key === 'Escape') { closePanel(); return; }
      const chord = shortcutFromEvent(event);
      const map = readShortcuts();
      const action = actions.find(a => map[a] === chord);
      if (!action) {
        if (actions.some(a => defaultShortcuts[a] === chord && map[a] !== chord)) {
          event.preventDefault(); event.stopImmediatePropagation();
        }
        return;
      }
      event.preventDefault(); event.stopImmediatePropagation();
      const state = useBrowserStore.getState();
      const id = state.activePane === 'right' ? state.splitTabId || state.activeTabId : state.activeTabId;
      switch (action) {
        case 'newTab': state.createTab(); break;
        case 'closeTab': state.closeTab(id); break;
        case 'reopenTab': state.reopenClosedTab(); break;
        case 'tabSearch': state.setCommandPaletteOpen(true, true); break;
        case 'commands': state.setCommandPaletteOpen(true); break;
        case 'split': state.toggleSplitView(); break;
        case 'downloads': state.setDownloadsDrawerOpen(!state.downloadsDrawerOpen); break;
        case 'reader': reader(); break;
        case 'find': state.setFindInPageOpen(!state.findInPageOpen); break;
        case 'sidebar': state.toggleSidebar(); break;
        case 'address': state.setIsOmnibarFocused(true); break;
        case 'bookmark': {
          const tab = state.tabs.find(t => t.id === id);
          if (tab) state.toggleBookmark(tab.url, tab.title);
          break;
        }
        case 'history': state.createTab('vesper://history'); break;
        case 'bookmarks': state.createTab('vesper://bookmarks'); break;
        case 'settings': state.setSettingsModalOpen(!state.settingsModalOpen); break;
        case 'back': state.goBack(id); break;
        case 'forward': state.goForward(id); break;
        case 'nextTab': state.cycleTab('next'); break;
        case 'previousTab': state.cycleTab('prev'); break;
        case 'reload': state.reloadTab(id); break;
      }
    };
    window.addEventListener('vesper:tools', open);
    window.addEventListener('vesper:reader', reader);
    window.addEventListener('keydown', keys, true);
    return () => {
      window.removeEventListener('vesper:tools', open);
      window.removeEventListener('vesper:reader', reader);
      window.removeEventListener('keydown', keys, true);
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, [cancelClose, closePanel]);

  useEffect(() => {
    if (!isElectron() || !store.settings.autoSleepMinutes) return;
    const timer = window.setInterval(() => {
      const state = useBrowserStore.getState();
      const age = (state.settings.autoSleepMinutes || 0) * 60_000;
      if (!age) return;
      state.tabs.forEach(t => {
        if (t.id !== state.activeTabId && t.id !== state.splitTabId && !t.pinned && !t.isAudible &&
          !t.sleeping && /^https?:/.test(t.url) && Date.now() - t.lastAccessed > age) {
          state.updateTabState(t.id, { sleeping: true, deferred: true });
        }
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [store.settings.autoSleepMinutes]);

  if (!isElectron() || !panel) return null;
  const groups = [...new Set(store.tabs.map(t => t.groupName).filter((g): g is string => !!g))];
  return <div className="desktop-tools-overlay fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-5"
    data-closing={closing} data-reduce-motion={store.settings.reduceMotion ? 'true' : 'false'} onMouseDown={closePanel}>
    <section role="dialog" aria-modal="true" aria-label={panel === 'reader' ? 'Reader mode' : 'Browser tools'}
      className="desktop-tools-panel w-full max-w-xl max-h-[85vh] overflow-auto rounded-2xl border border-white/15 bg-[#211e2b] text-zinc-100 shadow-2xl p-5"
      onMouseDown={e => e.stopPropagation()}>
      <header className="flex items-center gap-2 mb-4">
        {panel === 'reader' ? <BookOpen size={19} /> : <SlidersHorizontal size={19} />}
        <h2 className="font-semibold flex-1">{panel === 'reader' ? 'Reader mode' : 'Browser tools'}</h2>
        <button className="desktop-tools-icon" aria-label="Close" onClick={closePanel}><X size={18} /></button>
      </header>
      {panel === 'reader' ? <div className="desktop-tools-content">
        <label className="flex items-center gap-3 text-sm mb-4">Text size
          <input type="range" min="15" max="30" value={fontSize} onChange={e => setFontSize(+e.target.value)} />
        </label>
        {article && <article style={{ fontSize, lineHeight: 1.65 }}>
          <h1 className="font-bold text-2xl mb-4">{article.title}</h1>
          {article.paragraphs.map((p, i) => <p className="mb-4" key={i}>{p}</p>)}
        </article>}
      </div> : <>
        <div className="flex gap-2 mb-4">
          {(['tabs', 'shortcuts'] as const).map(s => <button key={s} onClick={() => { setSection(s); setMessage(''); }}
            className={`px-3 py-1.5 rounded-lg text-sm ${section === s ? 'bg-purple-700' : 'bg-white/10'}`}>{s === 'tabs' ? 'Tabs & playback' : 'Shortcuts'}</button>)}
        </div>
        {section === 'tabs' ? <div key="tabs" className="desktop-tools-content space-y-4 text-sm">
          <label className="block">Choose a tab
            <select className="block w-full mt-1 bg-[#302a3b] rounded-lg p-2" value={tab?.id || ''} onChange={e => setTabChoice(e.target.value)}>
              {store.tabs.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
          {tab && <>
            <label className="block">Tab group
              <select className="block w-full mt-1 bg-[#302a3b] rounded-lg p-2" value={tab.groupName || ''}
                onChange={e => store.updateTabState(tab.id, { groupName: e.target.value || undefined })}>
                <option value="">Ungrouped</option>
                {groups.map(g => <option key={g}>{g}</option>)}
              </select>
            </label>
            <form className="flex gap-2" onSubmit={e => {
              e.preventDefault(); const name = groupName.trim().slice(0, 32);
              if (name) { store.updateTabState(tab.id, { groupName: name }); setGroupName(''); }
            }}>
              <input className="flex-1 min-w-0 bg-white/10 rounded-lg p-2" placeholder="New group name" value={groupName} onChange={e => setGroupName(e.target.value)} />
              <button className="px-3 rounded-lg bg-purple-700">Create group</button>
            </form>
            <label className="flex items-center gap-3">Tab volume {tab.volume ?? 100}%
              <input className="flex-1" type="range" min="0" max="100" value={tab.volume ?? 100} onChange={e => {
                const volume = +e.target.value; store.updateTabState(tab.id, { volume }); void setTabVolume(tab.id, volume);
              }} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button className="bg-white/10 rounded-lg px-3 py-2" onClick={() => store.updateTabState(tab.id, { pinned: !tab.pinned })}>{tab.pinned ? 'Unpin' : 'Pin'} tab</button>
              <button disabled={tab.id === store.activeTabId || tab.id === store.splitTabId || !/^https?:/.test(tab.url)}
                className="bg-white/10 rounded-lg px-3 py-2 disabled:opacity-40"
                onClick={() => store.updateTabState(tab.id, { sleeping: true, deferred: true })}>Sleep tab</button>
              <button className="bg-white/10 rounded-lg px-3 py-2" onClick={() => { void captureTabPreview(tab.id); setMessage('Preview requested. Hover over the tab to see it.'); }}>Capture preview</button>
            </div>
          </>}
          <label className="block">Automatically sleep inactive tabs
            <select className="block w-full mt-1 bg-[#302a3b] rounded-lg p-2" value={store.settings.autoSleepMinutes || 0}
              onChange={e => store.updateSettings({ autoSleepMinutes: +e.target.value })}>
              <option value={0}>Off</option><option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={60}>1 hour</option>
            </select>
          </label>
          <div className="rounded-xl border border-white/10 bg-white/[.035] p-3">
            <h3 className="font-semibold">Backup and restore</h3>
            <p className="mt-1 text-xs text-zinc-400">Passwords, cookies, bookmarks and settings are included in an encrypted backup. Use the same passphrase to restore on another device.</p>
            <div className="mt-3 flex gap-2">
              <button className="rounded-lg bg-purple-700 px-3 py-2" onClick={() => { setBackupMode('export'); setBackupStatus(''); }}>Export backup</button>
              <button className="rounded-lg bg-white/10 px-3 py-2" onClick={() => { setBackupMode('restore'); setBackupStatus(''); }}>Restore backup</button>
            </div>
            {backupMode && <form className="mt-3 space-y-2" onSubmit={event => {
              event.preventDefault();
              if (backupPassphrase.length < 12) { setBackupStatus('Use at least 12 characters for the backup passphrase.'); return; }
              if (backupMode === 'export' && backupPassphrase !== backupPassphraseConfirm) { setBackupStatus('The passphrases do not match.'); return; }
              if (backupMode === 'export') void exportBackup(backupPassphrase);
            }}>
              <label className="block text-xs">{backupMode === 'export' ? 'Create a backup passphrase' : 'Enter the backup passphrase'}
                <input className="mt-1 block w-full rounded-lg bg-white/10 p-2 text-sm" type="password" autoComplete="new-password" minLength={12}
                  value={backupPassphrase} onChange={event => setBackupPassphrase(event.target.value)} />
              </label>
              {backupMode === 'export' && <label className="block text-xs">Confirm backup passphrase
                <input className="mt-1 block w-full rounded-lg bg-white/10 p-2 text-sm" type="password" autoComplete="new-password" minLength={12}
                  value={backupPassphraseConfirm} onChange={event => setBackupPassphraseConfirm(event.target.value)} />
              </label>}
              {backupMode === 'restore' && <label className="block text-xs">Choose the encrypted backup file
                <input className="mt-1 block w-full text-xs" type="file" accept=".json,application/json"
                  onChange={event => { const file = event.target.files?.[0]; if (file && backupPassphrase.length >= 12) void importBackup(file, backupPassphrase); else if (file) setBackupStatus('Enter the backup passphrase first.'); event.currentTarget.value = ''; }} />
              </label>}
              <div className="flex gap-2">
                {backupMode === 'export' && <button className="rounded-lg bg-purple-700 px-3 py-2 text-xs" type="submit">Create encrypted backup</button>}
                <button className="rounded-lg bg-white/10 px-3 py-2 text-xs" type="button" onClick={() => { setBackupMode(null); setBackupPassphrase(''); setBackupPassphraseConfirm(''); }}>Cancel</button>
              </div>
            </form>}
          </div>
          <button className="rounded-lg bg-white/10 px-3 py-2" onClick={() => void window.electronAPI!.shell.openExternal('https://github.com/DuskLabs-art/vesper-browser/issues/new?template=bug_report.yml')}>Report a bug</button>
          {backupStatus && <p role="status" className="text-xs text-purple-300">{backupStatus}</p>}
          <p className="text-xs text-zinc-400">Sleeping reloads the page when reopened. Pinned and playing tabs stay awake. Volume controls HTML media on the main page.</p>
          <button className="bg-purple-700 rounded-lg px-3 py-2" onClick={() => window.dispatchEvent(new Event('vesper:reader'))}>Read active page</button>
          <button className="ml-2 bg-white/10 rounded-lg px-3 py-2" onClick={() => store.reopenClosedTab()}>Reopen closed tab</button>
          {store.recentlyClosedTabs.length > 0 && <div>
            <h3 className="font-semibold mb-2">Recently closed</h3>
            {store.recentlyClosedTabs.slice(0, 8).map(t => <button key={t.id}
              className="block w-full text-left truncate rounded-lg px-2 py-1.5 hover:bg-white/10"
              onClick={() => { store.reopenClosedTab(t.id); setPanel(null); }}>{t.title || t.url}</button>)}
          </div>}
        </div> : <div key="shortcuts" className="desktop-tools-content space-y-2 text-sm">
          {actions.map(action => <div key={action} className="flex items-center justify-between gap-2">
            <span>{shortcutLabels[action]}</span>
            <button className="rounded-lg bg-white/10 px-3 py-1.5" onClick={() => { setRecording(action); setMessage('Press your new shortcut, or Escape to cancel.'); }}>
              {recording === action ? 'Press keys…' : shortcuts[action]}
            </button>
          </div>)}
          <button className="mt-3 underline" onClick={() => {
            localStorage.removeItem('vesper_desktop_shortcuts'); setShortcuts({ ...defaultShortcuts }); setRecording(null); setMessage('Defaults restored.');
          }}>Reset shortcuts</button>
        </div>}
      </>}
      {message && <p role="status" className="mt-3 text-sm text-purple-300">{message}</p>}
    </section>
  </div>;
}
