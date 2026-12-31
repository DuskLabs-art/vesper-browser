import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  X,
  PanelLeft,
  Download,
  Minus,
  Square,
  PictureInPicture2,
} from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';
import { minimizeWindow, toggleMaximizeWindow, closeWindow } from '../../lib/electronBridge';
import { togglePictureInPicture } from '../../lib/webviewRegistry';

export const WindowFrame: React.FC = () => {
  const {
    tabs,
    activeTabId,
    splitTabId,
    activePane,
    omnibarInput,
    isOmnibarFocused,
    setIsOmnibarFocused,
    navigateTab,
    goBack,
    goForward,
    reloadTab,
    stopTab,
    createTab,
    toggleSidebar,
    setDownloadsDrawerOpen,
    downloadsDrawerOpen,
    history,
    bookmarks,
    settings,
  } = useBrowserStore();

  const [editing, setEditing] = useState(false);
  const [mediaMessage, setMediaMessage] = useState('');
  useEffect(() => {
    if (!mediaMessage) return;
    const timer = window.setTimeout(() => setMediaMessage(''), 3500);
    return () => window.clearTimeout(timer);
  }, [mediaMessage]);
  const [localInput, setLocalInput] = useState('');
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const currentTabId = activePane === 'left' ? activeTabId : (splitTabId ?? activeTabId);
  const activeTab = tabs.find((t) => t.id === currentTabId);

  useEffect(() => {
    if (!editing) {
      setLocalInput(omnibarInput);
    }
  }, [omnibarInput, editing]);

  useEffect(() => {
    if (isOmnibarFocused) {
      setEditing(true);
      const initial = activeTab?.url?.startsWith('vesper://') ? '' : (activeTab?.url ?? '');
      setLocalInput(initial);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    }
  }, [isOmnibarFocused]);

  const go = (value: string) => {
    if (!value.trim()) return;
    if (currentTabId) navigateTab(currentTabId, value);
    else createTab(value);
    setEditing(false);
    setIsOmnibarFocused(false);
    inputRef.current?.blur();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const pick = suggestions[suggestionIndex];
    go(pick?.url || localInput);
  };

  const onFocus = () => {
    setEditing(true);
    const initial = activeTab?.url?.startsWith('vesper://') ? '' : (activeTab?.url ?? '');
    setLocalInput(initial);
    setTimeout(() => inputRef.current?.select(), 0);
  };

  const onBlur = () => {
    setEditing(false);
    setIsOmnibarFocused(false);
    setLocalInput(omnibarInput);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setEditing(false);
      setIsOmnibarFocused(false);
      inputRef.current?.blur();
    }
    if (e.key === 'ArrowDown' && suggestions.length) {
      e.preventDefault();
      setSuggestionIndex((i) => (i + 1) % suggestions.length);
    }
    if (e.key === 'ArrowUp' && suggestions.length) {
      e.preventDefault();
      setSuggestionIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
    }
  };

  const suggestions = (() => {
    const q = localInput.trim().toLowerCase();
    if (!editing || q.length < 1) return [];
    const fromHistory = history
      .filter((h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q))
      .slice(0, 5)
      .map((h) => ({ id: h.id, title: h.title, url: h.url, kind: 'History' as const }));
    const fromBookmarks = bookmarks
      .filter((b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q))
      .slice(0, 3)
      .map((b) => ({ id: b.id, title: b.title, url: b.url, kind: 'Bookmark' as const }));
    const merged: { id: string; title: string; url: string; kind: 'History' | 'Bookmark' | 'Search' }[] = [
      ...fromBookmarks,
      ...fromHistory,
    ].filter((item, idx, arr) => arr.findIndex((x) => x.url === item.url) === idx);

    if (q) {
      merged.unshift({
        id: 'typed',
        title:
          localInput.includes('.') && !localInput.includes(' ')
            ? `Go to ${localInput}`
            : `Search ${settings.defaultSearchEngine} for "${localInput}"`,
        url: localInput,
        kind: 'Search',
      });
    }
    return merged.slice(0, 8);
  })();

  const rawUrl = activeTab?.url || 'vesper://newtab';
  const isSecure = rawUrl.startsWith('https://') || rawUrl.startsWith('vesper://');

  return (
    <header
      data-tauri-drag-region
      className="vesper-chrome-bar h-[42px] min-h-[42px] max-h-[42px] flex items-center justify-between px-4 gap-4 relative z-30 select-none text-neutral-200"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* ── Left Navigation Controls ── */}
      <div
        className="flex items-center gap-2.5 ml-3 flex-shrink-0 text-neutral-400 text-sm"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {/* Sidebar Toggle */}
        <button
          type="button"
          onClick={toggleSidebar}
          className="p-1 rounded hover:bg-[#1f2128] hover:text-white transition-colors cursor-pointer"
          title="Toggle sidebar (Ctrl+B)"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        {/* Back */}
        <button
          type="button"
          onClick={() => currentTabId && goBack(currentTabId)}
          disabled={!activeTab?.canGoBack}
          className="p-1 rounded hover:bg-[#1f2128] hover:text-white transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          title="Back (Alt+Left)"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        {/* Forward */}
        <button
          type="button"
          onClick={() => currentTabId && goForward(currentTabId)}
          disabled={!activeTab?.canGoForward}
          className="p-1 rounded hover:bg-[#1f2128] hover:text-white transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          title="Forward (Alt+Right)"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        {/* Reload / Stop */}
        <button
          type="button"
          onClick={() => {
            if (!currentTabId) return;
            if (activeTab?.isLoading) stopTab(currentTabId);
            else reloadTab(currentTabId);
          }}
          className="p-1 rounded hover:bg-[#1f2128] hover:text-white transition-colors cursor-pointer"
          title={activeTab?.isLoading ? 'Stop (Esc)' : 'Reload (Ctrl+R)'}
        >
          {activeTab?.isLoading ? (
            <X className="w-4 h-4" />
          ) : (
            <RotateCw className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* ── Omnibox + downloads utility cluster ── */}
      <div className="vesper-address-cluster flex flex-1 max-w-[700px] mx-auto items-center gap-2.5 min-w-0" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
      <div
        data-tour="address"
        className={`vesper-address-bar flex-1 min-w-0 h-9 min-h-[36px] bg-[#15161c] hover:bg-[#1b1c24] border border-[#2a2d38] rounded-xl flex items-center px-3.5 gap-2 text-xs transition-all cursor-text relative${editing ? ' is-editing' : ''}`}
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        onClick={() => {
          if (!editing) {
            onFocus();
            inputRef.current?.focus();
          }
        }}
      >
        {editing ? (
          <form onSubmit={submit} className="w-full min-w-0 flex items-center gap-2">
            <span className="text-[11px] select-none text-neutral-400">
              {isSecure ? '🔒' : '🌐'}
            </span>
            <input
              ref={inputRef}
              type="text"
              value={localInput}
              onChange={(e) => setLocalInput(e.target.value)}
              onBlur={onBlur}
              onKeyDown={onKeyDown}
              placeholder="Search or enter web address..."
              aria-label="Search or enter web address"
              className="w-full min-w-0 bg-transparent text-neutral-100 placeholder-neutral-500 text-xs font-mono focus:outline-none border-none p-0"
              spellCheck={false}
              autoComplete="off"
            />
          </form>
        ) : (
          <>
            {/* Prefix: Lock icon + text vesper://newtab */}
            <span className="text-[11px] select-none text-neutral-300 shrink-0">
              {isSecure ? '🔒' : '🌐'}
            </span>
            <span className="vesper-address-text font-mono text-[12px] truncate flex-1 min-w-0" title={rawUrl} style={{ color: 'color-mix(in srgb, var(--vesper-accent) 55%, #f0e9dc)' }}>
              {rawUrl}
            </span>

            {/* Suffix: Shortcut keycap Ctrl+L */}
            <kbd className="text-[10px] text-neutral-500 bg-[#252833] px-1.5 py-0.5 rounded border border-[#323644] ml-auto shrink-0 font-mono select-none">
              Ctrl+L
            </kbd>
          </>
        )}

        {/* Suggestion Dropdown */}
        {editing && suggestions.length > 0 && (
          <div className="absolute top-[34px] left-0 right-0 bg-[#161421] border border-[#3b3552] rounded-lg shadow-2xl overflow-hidden z-50 py-1">
            {suggestions.map((item, idx) => (
              <div
                key={item.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  go(item.url);
                }}
                className={`px-3 py-1.5 flex items-center justify-between text-xs cursor-pointer ${
                  idx === suggestionIndex ? 'bg-[#28223a] text-white' : 'text-neutral-300 hover:bg-[#201d2d]'
                }`}
              >
                <span className="truncate flex-1">{item.title}</span>
                <span className="text-[10px] text-neutral-500 font-mono ml-2 uppercase shrink-0">
                  {item.kind}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {currentTabId && !rawUrl.startsWith('vesper://') && <button
        type="button"
        onClick={() => void togglePictureInPicture(currentTabId).then(setMediaMessage)}
        title="Picture-in-picture"
        aria-label="Toggle picture-in-picture"
        className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white"
      ><PictureInPicture2 className="w-4 h-4" /></button>}
      {mediaMessage && <div role="status" className="absolute top-full right-4 mt-2 rounded-lg bg-[#24222e] border border-white/15 px-3 py-2 text-xs shadow-xl">{mediaMessage}</div>}
      <button
        type="button"
        data-downloads-target
        onClick={() => setDownloadsDrawerOpen(!downloadsDrawerOpen)}
        className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white hover:bg-[#252730] border border-transparent hover:border-[#343743] transition-colors cursor-pointer"
        title="Downloads (Ctrl+J)"
      >
        <Download className="w-4 h-4" />
      </button>
      </div>

      {/* ── Right Utility & Window Controls ── */}
      <div
        className="flex items-center flex-shrink-0 -mr-3"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {/* Window Controls: Minimize, Maximize, Close */}
        <div className="flex h-[42px] items-center">
          {/* Minimize (—) */}
          <button
            type="button"
            onClick={minimizeWindow}
            className="h-[52px] w-12 text-neutral-400 hover:text-white flex items-center justify-center hover:bg-[#252730] transition-colors cursor-pointer"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          {/* Maximize (▢) */}
          <button
            type="button"
            onClick={toggleMaximizeWindow}
            className="h-[52px] w-12 text-neutral-400 hover:text-white flex items-center justify-center hover:bg-[#252730] transition-colors cursor-pointer"
            title="Maximize"
          >
            <Square className="w-[14px] h-[14px] shrink-0" strokeWidth={2} />
          </button>

          {/* Close (✕) */}
          <button
            type="button"
            onClick={closeWindow}
            className="h-[52px] w-12 text-neutral-400 hover:text-white flex items-center justify-center hover:bg-rose-600 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};

export default WindowFrame;
