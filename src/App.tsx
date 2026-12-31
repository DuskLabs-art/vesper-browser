import React, { useEffect, useRef, useState } from 'react';
import { FileDown, Sparkles, X } from 'lucide-react';
import { WindowFrame } from './components/chrome/WindowFrame';
import { Sidebar } from './components/sidebar/Sidebar';
import { EngineViewport } from './components/viewport/EngineViewport';
import { CommandPalette } from './components/overlays/CommandPalette';
import { DownloadsDrawer } from './components/overlays/DownloadsDrawer';
import { SettingsModal } from './components/overlays/SettingsModal';
import { FindInPage } from './components/overlays/FindInPage';
import { ShortcutsModal } from './components/overlays/ShortcutsModal';
import { ProductTour } from './components/overlays/ProductTour';
import { DesktopTools } from './components/overlays/DesktopTools';
import { SitePermissionPrompt } from './components/overlays/SitePermissionPrompt';
import { PasswordPrompt } from './components/overlays/PasswordPrompt';
import { OnboardingFlow } from './components/onboarding/OnboardingFlow';
import { useBrowserStore } from './store/browserStore';
import {
  getDefaultDownloadPath,
  isElectron,
  subscribeDownloads,
  subscribeNewTab,
  subscribeShieldBlocked,
  syncNativeShield,
} from './lib/electronBridge';
import { adjustZoom, openDevTools, resetZoom } from './lib/webviewRegistry';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isRustShell } from './lib/rustShell';

export const App: React.FC = () => {
  const [downloadFlight, setDownloadFlight] = useState<{ id: string; fileName: string; startX: number; startY: number; deltaX: number; deltaY: number } | null>(null);
  const downloadFlightTimer = useRef<number | null>(null);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [productTourOpen, setProductTourOpen] = useState(false);
  const [tourInvitationOpen, setTourInvitationOpen] = useState(false);
  const [zoomFeedback, setZoomFeedback] = useState<number | null>(null);
  const zoomTimer = useRef<number | null>(null);
  const showZoomFeedback = (percent: number) => {
    if (zoomTimer.current !== null) window.clearTimeout(zoomTimer.current);
    setZoomFeedback(percent);
    zoomTimer.current = window.setTimeout(() => setZoomFeedback(null), 1400);
  };
  useEffect(() => () => {
    if (zoomTimer.current !== null) window.clearTimeout(zoomTimer.current);
  }, []);
  const [showOnboarding, setShowOnboarding] = useState(
    () => {
      const setup = window.electronAPI?.setup;
      const newWindowsVersion = window.electronAPI?.platform === 'win32' &&
        setup?.version && localStorage.getItem('vesper_setup_version') !== setup.version;
      return Boolean(setup?.requestedAfterInstall || newWindowsVersion) ||
        !localStorage.getItem('vesper_onboarding_done');
    }
  );
  const {
    tabs, createTab, ensureActiveTab, hydrated,
    closeTab, reopenClosedTab, cycleTab,
    toggleSplitView, toggleSidebar,
    setCommandPaletteOpen, commandPaletteOpen,
    setDownloadsDrawerOpen, downloadsDrawerOpen,
    setSettingsModalOpen, settingsModalOpen,
    setFindInPageOpen, findInPageOpen,
    reloadTab, goBack, goForward, stopTab,
    activeTabId, activePane, splitTabId,
    setIsOmnibarFocused,
    addDownload, updateDownload, removeDownload, incrementShieldStats,
    shieldStats, updateSettings, settings,
    toggleBookmark,
  } = useBrowserStore();

  const previousNativeTabs = useRef(new Set(tabs.map(tab => tab.id)));
  useEffect(() => {
    if (!isRustShell()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<{ key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }>('native-shortcut', ({ payload }) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { ...payload, bubbles: true, cancelable: true }));
    }).then(fn => { if (disposed) fn(); else unlisten = fn; }).catch(console.error);
    return () => { disposed = true; unlisten?.(); };
  }, []);
  useEffect(() => {
    if (!isRustShell()) return;
    const current = new Set(tabs.map(tab => tab.id));
    for (const id of previousNativeTabs.current) {
      if (!current.has(id)) void invoke('native_tab_close', { tabId: id }).catch(console.error);
    }
    previousNativeTabs.current = current;
  }, [tabs]);

  useEffect(() => {
    if (showOnboarding) return;
    const finish = () => ensureActiveTab();
    const persistApi = (useBrowserStore as typeof useBrowserStore & {
      persist?: { onFinishHydration?: (cb: () => void) => () => void; hasHydrated?: () => boolean };
    }).persist;
    if (persistApi?.hasHydrated?.()) finish();
    const unsub = persistApi?.onFinishHydration?.(finish);
    if (hydrated) finish();
    return () => { unsub?.(); };
  }, [hydrated, ensureActiveTab, showOnboarding]);

  useEffect(() => {
    if (showOnboarding || !hydrated) return;
    if (localStorage.getItem('vesper_tutorial_seen') || localStorage.getItem('vesper_tutorial_prompted')) return;
    setTourInvitationOpen(true);
  }, [showOnboarding, hydrated]);

  const answerTourInvitation = (start: boolean) => {
    localStorage.setItem('vesper_tutorial_prompted', '1');
    setTourInvitationOpen(false);
    if (start) setProductTourOpen(true);
  };

  useEffect(() => {
    const reopenSetup = () => setShowOnboarding(true);
    window.addEventListener('vesper:run-setup', reopenSetup);
    return () => window.removeEventListener('vesper:run-setup', reopenSetup);
  }, []);

  useEffect(() => {
    void getDefaultDownloadPath().then((path) => {
      const current = useBrowserStore.getState().settings.downloadPath;
      if (path && !current) updateSettings({ downloadPath: path });
    });
  }, [updateSettings]);

  useEffect(() => {
    if (settings.downloadPath) {
      void window.electronAPI?.downloads.setPath(settings.downloadPath);
      if (isRustShell()) void invoke('native_download_directory', { path: settings.downloadPath }).catch(console.error);
    }
  }, [settings.downloadPath]);

  useEffect(() => {
    void syncNativeShield(shieldStats.enabled, shieldStats.shieldLevel);
  }, [shieldStats.enabled, shieldStats.shieldLevel]);

  useEffect(() => {
    const unsubDl = subscribeDownloads({
      onStarted: (item) => {
        addDownload(item);
        setDownloadsDrawerOpen(true);
        const target = document.querySelector<HTMLElement>('[data-downloads-target]');
        const bounds = target?.getBoundingClientRect();
        const startX = Math.round(window.innerWidth * .56);
        const startY = Math.round(window.innerHeight * .56);
        const endX = bounds ? bounds.left + bounds.width / 2 : window.innerWidth - 75;
        const endY = bounds ? bounds.top + bounds.height / 2 : 26;
        setDownloadFlight({ id: item.id, fileName: item.fileName, startX, startY, deltaX: endX - startX, deltaY: endY - startY });
        if (downloadFlightTimer.current !== null) window.clearTimeout(downloadFlightTimer.current);
        downloadFlightTimer.current = window.setTimeout(() => setDownloadFlight(current => current?.id === item.id ? null : current), 1100);
        window.setTimeout(() => {
          const button = document.querySelector<HTMLElement>('[data-downloads-target]');
          button?.classList.add('download-target-arrival');
          window.setTimeout(() => button?.classList.remove('download-target-arrival'), 650);
        }, 760);
      },
      onProgress: (item) => updateDownload(item.id, item),
      onDone: (item) => {
        if (item.state === 'cancelled') removeDownload(item.id);
        else updateDownload(item.id, item);
      },
    });
    const unsubTab = subscribeNewTab((url) => createTab(url));
    const unsubShield = subscribeShieldBlocked(incrementShieldStats);
    return () => {
      unsubDl();
      unsubTab();
      unsubShield();
      if (downloadFlightTimer.current !== null) window.clearTimeout(downloadFlightTimer.current);
    };
  }, [addDownload, updateDownload, removeDownload, createTab, incrementShieldStats, setDownloadsDrawerOpen]);

  useEffect(() => {
    const currentTabId = () => (activePane === 'left' ? activeTabId : splitTabId || activeTabId);

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.ctrlKey && !e.shiftKey && key === 't') {
        e.preventDefault(); createTab(); return;
      }
      if (e.ctrlKey && e.shiftKey && key === 't') {
        e.preventDefault(); reopenClosedTab(); return;
      }
      if (e.ctrlKey && key === 'w') {
        e.preventDefault();
        closeTab(currentTabId()); return;
      }
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault(); cycleTab(e.shiftKey ? 'prev' : 'next'); return;
      }
      if (e.ctrlKey && e.key === '\\') {
        e.preventDefault(); toggleSplitView(); return;
      }
      if (e.ctrlKey && e.shiftKey && key === 'a') {
        e.preventDefault(); setCommandPaletteOpen(true, true); return;
      }
      if (e.ctrlKey && key === 'k') {
        e.preventDefault(); setCommandPaletteOpen(!commandPaletteOpen); return;
      }
      if (e.ctrlKey && key === 'j') {
        e.preventDefault(); setDownloadsDrawerOpen(!downloadsDrawerOpen); return;
      }
      if (e.ctrlKey && key === 'f') {
        e.preventDefault(); setFindInPageOpen(!findInPageOpen); return;
      }
      if (e.ctrlKey && key === 'b') {
        e.preventDefault(); toggleSidebar(); return;
      }
      if (e.ctrlKey && key === 'l') {
        e.preventDefault(); setIsOmnibarFocused(true); return;
      }
      if (e.ctrlKey && key === 'd') {
        e.preventDefault();
        const tab = tabs.find(t => t.id === currentTabId());
        if (tab) toggleBookmark(tab.url, tab.title);
        return;
      }
      if (e.ctrlKey && key === 'h') {
        e.preventDefault(); createTab('vesper://history'); return;
      }
      if (e.ctrlKey && e.shiftKey && key === 'b') {
        e.preventDefault(); createTab('vesper://bookmarks'); return;
      }
      if (e.ctrlKey && e.key === ',') {
        e.preventDefault(); setSettingsModalOpen(!settingsModalOpen); return;
      }
      if (e.ctrlKey && (e.key === '/' || e.key === '?')) {
        e.preventDefault(); setShortcutsModalOpen(p => !p); return;
      }
      if (e.ctrlKey && e.shiftKey && key === 'i') {
        e.preventDefault(); openDevTools(currentTabId()); return;
      }
      if ((e.ctrlKey && key === 'r') || e.key === 'F5') {
        e.preventDefault();
        if (e.ctrlKey && tabs.find(t => t.id === currentTabId())?.isLoading) {
          stopTab(currentTabId());
        } else {
          reloadTab(currentTabId());
        }
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault(); goBack(currentTabId()); return;
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault(); goForward(currentTabId()); return;
      }
      if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
        e.preventDefault(); showZoomFeedback(Math.round(adjustZoom(currentTabId(), 0.1) * 100)); return;
      }
      if (e.ctrlKey && e.key === '-') {
        e.preventDefault(); showZoomFeedback(Math.round(adjustZoom(currentTabId(), -0.1) * 100)); return;
      }
      if (e.ctrlKey && e.key === '0') {
        e.preventDefault(); resetZoom(currentTabId()); showZoomFeedback(100); return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    createTab, closeTab, reopenClosedTab, cycleTab,
    toggleSplitView, toggleSidebar, toggleBookmark, tabs,
    commandPaletteOpen, setCommandPaletteOpen,
    downloadsDrawerOpen, setDownloadsDrawerOpen,
    settingsModalOpen, setSettingsModalOpen,
    findInPageOpen, setFindInPageOpen,
    reloadTab, stopTab, goBack, goForward, setIsOmnibarFocused,
    activeTabId, activePane, splitTabId,
  ]);

  if (showOnboarding) {
    return (
      <div
        className="vesper-app fixed inset-0 overflow-hidden bg-[#1c1d22]"
        style={{ fontFamily: "'Plus Jakarta Sans', -apple-system, sans-serif" }}
      >
        <OnboardingFlow onComplete={() => {
          setShowOnboarding(false);
          setTourInvitationOpen(true);
        }} />
      </div>
    );
  }

  return (
    <div
        className="vesper-shell w-screen h-screen overflow-hidden flex flex-row select-none font-sans text-neutral-200"
        data-vesper-theme={settings.theme || 'vesper-gold'}
        data-desktop-motion={isElectron() ? 'true' : undefined}
        data-reduce-motion={settings.reduceMotion ? 'true' : 'false'}
        data-sidebar-grain={settings.sidebarTexture !== false ? 'true' : 'false'}
        data-sidebar-material={settings.sidebarMaterial || 'vesper-gold'}
        data-sidebar-layout={settings.sidebarLayout || 'classic'}
        data-custom-window-color={settings.adaptiveWindow !== false || settings.windowColor ? 'true' : 'false'}
        data-ui-density={settings.uiDensity || 'comfortable'}
      style={{
        fontFamily: "'Plus Jakarta Sans', -apple-system, sans-serif",
        '--vesper-accent': settings.accentColor || '#dda563',
        '--accent': settings.accentColor || '#dda563',
        '--sidebar-opacity': String((settings.sidebarOpacity ?? 72) / 100),
        '--grain-opacity': String((settings.grainStrength ?? 30) / 100),
        '--vesper-radius': `${settings.cornerRadius ?? 10}px`,
        '--sidebar-color': settings.sidebarColor || '#25282a',
        '--window-color': settings.adaptiveWindow !== false
          ? `color-mix(in srgb, ${settings.sidebarColor || '#25282a'} ${Math.round((settings.colorHarmony ?? 0) * 0.42)}%, #0e0f15)`
          : settings.windowColor || '#141719',
        '--sidebar-opacity-percent': `${settings.sidebarOpacity ?? 72}%`,
      } as React.CSSProperties}
    >
      {/* 1. Left rail sidebar */}
      <Sidebar onStartTour={() => setProductTourOpen(true)} />

      {/* Main Area: Top Bar + Viewport (Gray Background) */}
      <div className="vesper-main flex-1 flex flex-col h-full overflow-hidden relative min-w-0">
        {/* 2. Top Window Chrome / Omnibox */}
        <WindowFrame />

        {/* 4. Active Downloads Popover / Flyout */}
        <DownloadsDrawer />

        {/* 3. Main Central Viewport (Gray Background) */}
        <main className="vesper-viewport flex-1 w-full h-full relative overflow-hidden" style={{ paddingTop: isRustShell() && findInPageOpen ? 42 : undefined }}>
          <EngineViewport suspended={commandPaletteOpen || downloadsDrawerOpen || settingsModalOpen || (!isRustShell() && findInPageOpen) || shortcutsModalOpen || productTourOpen || tourInvitationOpen} />
          <FindInPage />
        </main>
      </div>

      {downloadFlight && <div className="download-flight-layer" aria-hidden="true">
        <div key={downloadFlight.id} className="download-flight-file" style={{ left: downloadFlight.startX, top: downloadFlight.startY, '--flight-dx': `${downloadFlight.deltaX}px`, '--flight-dy': `${downloadFlight.deltaY}px` } as React.CSSProperties}>
          <span className="download-flight-icon"><FileDown /></span>
          <span className="download-flight-name">{downloadFlight.fileName}</span>
        </div>
      </div>}

      {zoomFeedback !== null && <div className="vesper-zoom-feedback" role="status">
        Page zoom <strong>{zoomFeedback}%</strong>
      </div>}

      <CommandPalette />
      <DesktopTools />
      <SitePermissionPrompt />
      <PasswordPrompt />
      <SettingsModal />
      <ShortcutsModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />
      {tourInvitationOpen && <section
        role="dialog" aria-labelledby="tour-invitation-title"
        className="fixed bottom-5 right-5 z-50 w-[330px] rounded-2xl border border-white/15 bg-[#24212e] p-4 text-neutral-100 shadow-2xl animate-entrance"
      >
        <div className="flex items-start gap-3">
          <span className="rounded-xl p-2" style={{ color: 'var(--vesper-accent)', background: 'color-mix(in srgb, var(--vesper-accent) 18%, transparent)' }}><Sparkles size={19} /></span>
          <div className="flex-1">
            <h2 id="tour-invitation-title" className="font-semibold text-sm">Would you like a quick tour?</h2>
            <p className="mt-1 text-xs leading-relaxed text-neutral-300">See where to find tabs, downloads, quick links, and settings.</p>
          </div>
          <button type="button" aria-label="Dismiss tour invitation" onClick={() => answerTourInvitation(false)} className="text-neutral-400 hover:text-white"><X size={16} /></button>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => answerTourInvitation(false)} className="rounded-lg px-3 py-1.5 text-xs text-neutral-300 hover:bg-white/10">Maybe later</button>
          <button type="button" onClick={() => answerTourInvitation(true)} className="rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: 'var(--vesper-accent)', color: '#21180e' }}>Start tour</button>
        </div>
      </section>}
      <ProductTour
        isOpen={productTourOpen}
        onClose={() => setProductTourOpen(false)}
        onOpenSettings={() => setSettingsModalOpen(true)}
      />
    </div>
  );
};

export default App;
