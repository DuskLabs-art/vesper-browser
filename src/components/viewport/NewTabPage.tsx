import React, { useState, useRef, useEffect } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, Clock, Plus, Save, Search, Settings2, Trash2 } from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';
import type { PinnedApp } from '../../types/browser';
import { MagneticButton } from '../chrome/MagneticButton';

interface NewTabPageProps {
  tabId: string;
}

export const NewTabPage: React.FC<NewTabPageProps> = ({ tabId }) => {
  const [query, setQuery] = useState('');
  const [manageQuickLinks, setManageQuickLinks] = useState(false);
  const [newLinkName, setNewLinkName] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [quickLinkError, setQuickLinkError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { navigateTab, history, settings, pinnedApps, addQuickLink, updateQuickLink, removeQuickLink, moveQuickLink } = useBrowserStore();
  const recentPages = history.filter(item => item.url.startsWith('http')).slice(0, 3);

  useEffect(() => {
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement !== inputRef.current &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    navigateTab(tabId, query);
  };

  const addLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newLinkUrl.trim();
    if (!raw) { setQuickLinkError('Enter a website address.'); return; }
    const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    let normalized = '';
    try {
      const parsed = new URL(candidate);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      normalized = parsed.href;
    } catch { setQuickLinkError('Enter a valid http or https website address.'); return; }
    const id = addQuickLink(newLinkName || new URL(normalized).hostname.replace(/^www\./, ''), normalized);
    if (!id) { setQuickLinkError('That link is invalid or already on your list.'); return; }
    setNewLinkName(''); setNewLinkUrl(''); setQuickLinkError('');
  };

  return (
    <div
      className="vesper-newtab-page flex-1 h-full flex flex-col items-center justify-center p-6 relative overflow-y-auto select-none"
      data-purpose="new-tab-content"
    >
      {/* Central Stack */}
      <div className="vesper-newtab-content w-full max-w-[680px] flex flex-col items-center relative z-10">
        {/* Main hero mark — intentionally unframed so the planet can stand on its own. */}
        {settings.showNewTabLogo !== false && <div className="newtab-hero-mark flex items-center justify-center relative w-[124px] h-[98px]" style={{ marginBottom: 28 }}>
          <span
            className="absolute w-[84px] h-[48px] rounded-full bg-slate-300/[0.10] blur-[22px]"
            aria-hidden="true"
          />
          <img
            src="./vesper-planet-mono.png"
            alt="Vesper logo"
            className="relative w-[132px] h-[132px] object-contain scale-[1.18] drop-shadow-[0_12px_22px_rgba(198,204,218,0.18)] transition-transform duration-300 hover:scale-[1.23] cursor-default"
            onError={(e) => {
              (e.target as HTMLImageElement).src = './vesper-planet-mono.png';
            }}
          />
        </div>}

        {/* Search Bar */}
        <form onSubmit={handleSearch} className="w-full">
          <div className="newtab-search-shell w-full overflow-hidden rounded-2xl border border-white/[0.07] bg-[#282826] shadow-[0_18px_44px_rgba(0,0,0,0.22)] focus-within:border-purple-400/30 transition-colors">
            <div className="h-[62px] flex items-center px-5 gap-3">
              <Search className="w-[18px] h-[18px] text-neutral-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search or enter a web address"
                className="flex-1 bg-transparent text-[15px] text-neutral-100 placeholder-neutral-400 focus:outline-none border-none p-0 focus:ring-0 font-normal selection:bg-purple-600 selection:text-white"
                spellCheck={false}
                autoComplete="off"
              />
              <MagneticButton
                type="submit"
                title="Search (Enter)"
                className="w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-purple-600 text-neutral-400 hover:text-white flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-95"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
            {settings.showPrivacyStatus !== false && <div className="h-[42px] border-t border-white/[0.055] flex items-center justify-between px-5 text-[12px]">
              <span className="text-neutral-500">Private session · no telemetry</span>
              <span className="text-neutral-600">Press Enter to search</span>
            </div>}
          </div>
        </form>

        {settings.showNewTabTagline !== false && <p className="newtab-tagline">A little more room to explore.</p>}

        {settings.showQuickLinks !== false && <section className="newtab-shortcuts w-full" data-tour="quick-links" aria-label="Quick links">
          <div className="newtab-section-heading"><span>Quick links</span><button type="button" onClick={() => { setManageQuickLinks(value => !value); setQuickLinkError(''); }} aria-expanded={manageQuickLinks}><Settings2 className="w-3 h-3" />{manageQuickLinks ? 'Done' : 'Customize'}</button></div>
          <div className="newtab-shortcut-grid">
            {pinnedApps.map(link => (
              <button key={link.id} type="button" className="newtab-shortcut" onClick={() => navigateTab(tabId, link.url)} title={link.url}>
                <img src={link.favicon || `https://www.google.com/s2/favicons?domain=${encodeURIComponent(link.domain)}&sz=64`} alt="" />
                <span>{link.name}</span>
                <ArrowUpRight className="newtab-shortcut-arrow" aria-hidden="true" />
              </button>
            ))}
            {pinnedApps.length === 0 && !manageQuickLinks && <button type="button" className="newtab-shortcut newtab-shortcut-add" onClick={() => setManageQuickLinks(true)}><Plus className="w-4 h-4" /><span>Add your first link</span></button>}
          </div>
          {manageQuickLinks && <div className="newtab-link-manager">
            <form className="newtab-add-link" onSubmit={addLink}>
              <input aria-label="Link name" value={newLinkName} onChange={event => setNewLinkName(event.target.value)} placeholder="Name (optional)" maxLength={32} />
              <input aria-label="Website address" value={newLinkUrl} onChange={event => setNewLinkUrl(event.target.value)} placeholder="https://example.com" />
              <button type="submit" title="Add quick link"><Plus className="w-4 h-4" /><span>Add</span></button>
            </form>
            {quickLinkError && <p className="newtab-link-error" role="alert">{quickLinkError}</p>}
            <div className="newtab-link-manager-list">
              {pinnedApps.map((link, index) => <QuickLinkEditor key={link.id} link={link} index={index} count={pinnedApps.length} onSave={updateQuickLink} onRemove={removeQuickLink} onMove={moveQuickLink} />)}
            </div>
            <p className="newtab-link-hint">Links are saved on this device. Use the arrows to arrange them.</p>
          </div>}
        </section>}

        {settings.showRecentlyVisited !== false && recentPages.length > 0 && (
          <section className="newtab-recent w-full" aria-label="Recently visited">
            <div className="newtab-section-heading"><span><Clock className="w-3.5 h-3.5" /> Pick up where you left off</span><button type="button" onClick={() => navigateTab(tabId, 'vesper://history')}>History <ArrowUpRight className="w-3 h-3" /></button></div>
            <div className="newtab-recent-list">
              {recentPages.map(page => {
                let domain = page.url;
                try { domain = new URL(page.url).hostname.replace(/^www\./, ''); } catch { /* keep the readable URL */ }
                return <button key={page.id} type="button" className="newtab-recent-entry" onClick={() => navigateTab(tabId, page.url)}>
                  {page.favicon ? <img src={page.favicon} alt="" /> : <span className="newtab-recent-dot" />}
                  <span className="newtab-recent-title">{page.title || domain}</span>
                  <span className="newtab-recent-domain">{domain}</span>
                </button>;
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

const QuickLinkEditor: React.FC<{
  link: PinnedApp;
  index: number;
  count: number;
  onSave: (id: string, name: string, url: string) => boolean;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}> = ({ link, index, count, onSave, onRemove, onMove }) => {
  const [name, setName] = useState(link.name);
  const [url, setUrl] = useState(link.url);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);
  useEffect(() => { setName(link.name); setUrl(link.url); }, [link.name, link.url]);
  return <div className="newtab-link-manager-row">
    <input aria-label={`${link.name} link name`} value={name} onChange={event => { setName(event.target.value); setSaved(false); setSaveError(false); }} maxLength={32} />
    <input aria-label={`${link.name} website address`} value={url} onChange={event => { setUrl(event.target.value); setSaved(false); setSaveError(false); }} />
    <div className="newtab-link-manager-actions">
      <button type="button" aria-label={`Move ${link.name} up`} title="Move up" disabled={index === 0} onClick={() => onMove(link.id, -1)}><ArrowUp className="w-3.5 h-3.5" /></button>
      <button type="button" aria-label={`Move ${link.name} down`} title="Move down" disabled={index === count - 1} onClick={() => onMove(link.id, 1)}><ArrowDown className="w-3.5 h-3.5" /></button>
      <button type="button" aria-label={`Save ${link.name}`} title={saveError ? 'Use a unique http or https link and a name' : 'Save changes'} className={saved ? 'is-saved' : ''} onClick={() => { const result = onSave(link.id, name, /^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`); setSaved(result); setSaveError(!result); }}>{saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}</button>
      <button type="button" aria-label={`Remove ${link.name}`} title="Remove quick link" onClick={() => onRemove(link.id)}><Trash2 className="w-3.5 h-3.5" /></button>
    </div>
  </div>;
};

export default NewTabPage;
