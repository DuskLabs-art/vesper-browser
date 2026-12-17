import React, { useState, useRef, useEffect } from 'react';
import { ArrowUp, ArrowUpRight, Clock, Search } from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';
import { MagneticButton } from '../chrome/MagneticButton';

interface NewTabPageProps {
  tabId: string;
}

export const NewTabPage: React.FC<NewTabPageProps> = ({ tabId }) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { navigateTab, history } = useBrowserStore();

  const quickLinks = [
    { label: 'Google', url: 'https://www.google.com', tone: 'blue' },
    { label: 'Gmail', url: 'https://mail.google.com', tone: 'rose' },
    { label: 'YouTube', url: 'https://www.youtube.com', tone: 'coral' },
    { label: 'ChatGPT', url: 'https://chatgpt.com', tone: 'mint' },
    { label: 'Maps', url: 'https://maps.google.com', tone: 'blue' },
    { label: 'GitHub', url: 'https://github.com', tone: 'lilac' },
  ];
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

  return (
    <div
      className="vesper-newtab-page flex-1 h-full flex flex-col items-center justify-center p-6 relative overflow-y-auto select-none"
      data-purpose="new-tab-content"
    >
      {/* Central Stack */}
      <div className="vesper-newtab-content w-full max-w-[680px] flex flex-col items-center relative z-10">
        {/* Main hero mark — intentionally unframed so the planet can stand on its own. */}
        <div className="newtab-hero-mark flex items-center justify-center relative w-[124px] h-[98px]" style={{ marginBottom: 28 }}>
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
        </div>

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
            <div className="h-[42px] border-t border-white/[0.055] flex items-center justify-between px-5 text-[12px]">
              <span className="text-neutral-500">Private session · no telemetry</span>
              <span className="text-neutral-600">Press Enter to search</span>
            </div>
          </div>
        </form>

        <p className="newtab-tagline">A little more room to explore.</p>

        <section className="newtab-shortcuts w-full" aria-label="Quick links">
          <div className="newtab-section-heading"><span>Quick links</span><span>Your everyday web</span></div>
          <div className="newtab-shortcut-grid">
            {quickLinks.map(link => (
              <button key={link.label} type="button" className={`newtab-shortcut shortcut-${link.tone}`} onClick={() => navigateTab(tabId, link.url)}>
                <img src={`https://www.google.com/s2/favicons?domain=${new URL(link.url).hostname}&sz=64`} alt="" />
                <span>{link.label}</span>
                <ArrowUpRight className="newtab-shortcut-arrow" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {recentPages.length > 0 && (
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

export default NewTabPage;
