import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Tab } from '../../types/browser';
import { useBrowserStore } from '../../store/browserStore';
import { NativeViewportSuspended } from '../../lib/rustShell';

type PageEvent = { tabId: string; url: string; title?: string; loading?: boolean };
const histories = new Map<string, { urls: string[]; index: number }>();

function recordLocation(id: string, url: string) {
  const history = histories.get(id) ?? { urls: [], index: -1 };
  if (history.urls[history.index] !== url) {
    const previous = history.urls.lastIndexOf(url);
    if (previous >= 0) history.index = previous;
    else {
      history.urls = [...history.urls.slice(0, history.index + 1), url];
      history.index++;
    }
  }
  histories.set(id, history);
  return { canGoBack: history.index > 0, canGoForward: history.index < history.urls.length - 1 };
}

export function RustWebviewPane({ tab, visible }: { tab: Tab; visible: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const latestUrl = useRef(tab.url);
  const pageUrl = useRef('');
  const ready = useRef(false);
  const opened = useRef(false);
  const requestedUrl = useRef('');
  const suspended = useContext(NativeViewportSuspended);
  latestUrl.current = tab.url;
  const shown = visible && !suspended;
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    let stopped = false;
    let pending = false;
    let lastAudible = false;
    const timer = window.setInterval(async () => {
      if (!opened.current || pending || stopped) return;
      pending = true;
      try {
        const audible = await invoke<boolean>('native_tab_audible', { tabId: tab.id });
        if (!stopped && audible !== lastAudible) {
          lastAudible = audible;
          useBrowserStore.getState().updateTabState(tab.id, { isAudible: audible });
        }
      } catch {
        // Older or unsupported native webviews may not expose audio state.
        stopped = true;
        window.clearInterval(timer);
      } finally {
        pending = false;
      }
    }, 750);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [tab.id]);

  const bounds = () => {
    const rect = element.current?.getBoundingClientRect();
    return rect && { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  };
  const openNative = async (rect: { x: number; y: number; width: number; height: number }) => {
    requestedUrl.current = latestUrl.current;
    await invoke('native_tab_open', { tabId: tab.id, url: latestUrl.current, ...rect });
    opened.current = true;
    if (useBrowserStore.getState().tabs.find(t => t.id === tab.id)?.isMuted) {
      await invoke('native_tab_mute', { tabId: tab.id, muted: true });
    }
  };

  useEffect(() => {
    let disposed = false;
    const unlisten: Array<() => void> = [];
    const start = async () => {
      const load = await listen<PageEvent>('native-tab-load', ({ payload }) => {
        if (payload.tabId !== tab.id) return;
        pageUrl.current = payload.url;
        requestedUrl.current = payload.url;
        const flags = recordLocation(tab.id, payload.url);
        useBrowserStore.getState().updateTabState(tab.id, {
          url: payload.url, isLoading: !!payload.loading, ...flags,
        });
      });
      if (disposed) { load(); return; }
      unlisten.push(load);
      const title = await listen<PageEvent>('native-tab-title', ({ payload }) => {
        if (payload.tabId !== tab.id || !payload.title) return;
        const store = useBrowserStore.getState();
        store.updateTabState(tab.id, { title: payload.title });
        if (/^https?:/.test(payload.url)) {
          store.addHistoryItem({ url: payload.url, title: payload.title, favicon: '', visitedAt: Date.now() });
        }
      });
      if (disposed) { title(); return; }
      unlisten.push(title);
      ready.current = true;
      if (shownRef.current) await open();
    };
    const open = async () => {
      const rect = bounds();
      if (!rect || !rect.width || !rect.height) return;
      await openNative(rect);
      if (disposed || !shownRef.current) {
        await invoke('native_tab_visibility', { tabId: tab.id, visible: false });
      }
    };
    void start().catch(console.error);
    return () => {
      disposed = true;
      ready.current = false;
      unlisten.forEach(fn => fn());
      void invoke('native_tab_visibility', { tabId: tab.id, visible: false }).catch(console.error);
    };
  }, [tab.id]);

  useLayoutEffect(() => {
    if (!ready.current) return;
    const rect = bounds();
    if (shown && rect && rect.width && rect.height) {
      if (opened.current) {
        void invoke('native_tab_bounds', { tabId: tab.id, ...rect })
          .then(() => invoke('native_tab_visibility', { tabId: tab.id, visible: true }))
          .catch(console.error);
      } else {
        void openNative(rect).catch(console.error);
      }
    } else if (opened.current) {
      void invoke('native_tab_visibility', { tabId: tab.id, visible: false }).catch(console.error);
    }
  }, [tab.id, shown]);

  useEffect(() => {
    if (!ready.current || !opened.current || !shown || tab.url === requestedUrl.current || tab.url === pageUrl.current) return;
    const rect = bounds();
    if (rect && rect.width && rect.height) {
      void openNative(rect).catch(console.error);
    }
  }, [tab.id, tab.url, shown]);

  useLayoutEffect(() => {
    if (!shown || !element.current) return;
    const resize = () => {
      const rect = bounds();
      if (ready.current && rect && rect.width && rect.height) {
        void invoke('native_tab_bounds', { tabId: tab.id, ...rect }).catch(console.error);
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element.current);
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, [tab.id, shown]);

  return <div ref={element} className="h-full w-full" style={{ background: '#fff' }} />;
}
