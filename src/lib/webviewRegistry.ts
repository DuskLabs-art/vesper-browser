import { isRustShell, nativeTabAction } from './rustShell';
import { invoke } from '@tauri-apps/api/core';

type FindOptions = { forward?: boolean; findNext?: boolean };

type WebviewEl = HTMLElement & {
  src: string;
  loadURL?: (url: string) => Promise<void> | void;
  getURL?: () => string;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  setAudioMuted: (muted: boolean) => void;
  findInPage: (text: string, options?: FindOptions) => void;
  stopFindInPage: (action: 'clearSelection' | 'keepSelection' | 'activateSelection') => void;
  setZoomFactor: (factor: number) => void;
  getZoomFactor: () => number;
  openDevTools: () => void;
  executeJavaScript?: (code: string, userGesture?: boolean) => Promise<unknown>;
  capturePage?: () => Promise<{ toDataURL: () => string }>;
};

const webviews = new Map<string, WebviewEl>();
const zoom = new Map<string, number>();
const zoomProfiles = new Map<string, string>();
const zoomListeners = new Map<string, () => void>();
const foundListeners = new Map<string, (active: number, total: number) => void>();
const previews = new Map<string, string>();

export async function captureTabPreview(tabId: string): Promise<string | undefined> {
  const view = webviews.get(tabId);
  try {
    const image = await view?.capturePage?.();
    if (image) {
      const preview = image.toDataURL();
      previews.set(tabId, preview);
      return preview;
    }
  } catch { /* A hidden or starting tab may not have a frame yet. */ }
  return previews.get(tabId);
}

export function forgetTabPreview(tabId: string) { previews.delete(tabId); }

export async function setTabVolume(tabId: string, volume: number) {
  const view = webviews.get(tabId);
  if (!view?.executeJavaScript) return;
  const level = Math.max(0, Math.min(1, volume / 100));
  try {
    await view.executeJavaScript(`(() => {
      const level = ${level};
      const apply = node => {
        if (node instanceof HTMLMediaElement) node.volume = level;
        node.querySelectorAll?.('audio,video').forEach(media => { media.volume = level; });
      };
      apply(document);
      window.__vesperVolumeObserver?.disconnect();
      if (level < 1) {
        const observer = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(apply)));
        observer.observe(document.documentElement, { childList: true, subtree: true });
        window.__vesperVolumeObserver = observer;
      }
    })()`);
  } catch { /* The page may be navigating. */ }
}

export async function readTabArticle(tabId: string): Promise<{ title: string; paragraphs: string[] } | null> {
  const view = webviews.get(tabId);
  if (!view?.executeJavaScript) return null;
  try {
    const result = await view.executeJavaScript(`(() => {
      const root = document.querySelector('article, main, [role="main"]') || document.body;
      if (!root) return null;
      const paragraphs = [...root.querySelectorAll('h1,h2,h3,p,li')]
        .map(node => (node.innerText || '').trim()).filter(text => text.length > 35).slice(0, 150);
      return paragraphs.length ? { title: document.title, paragraphs } : null;
    })()`);
    if (result && typeof result === 'object' && 'paragraphs' in result && Array.isArray(result.paragraphs)) {
      return result as { title: string; paragraphs: string[] };
    }
  } catch { /* Some pages do not expose readable content. */ }
  return null;
}

function zoomKey(tabId: string, url: string): string | null {
  try {
    const page = new URL(url);
    if (page.protocol !== 'https:' && page.protocol !== 'http:') return null;
    return `vesper-zoom:${zoomProfiles.get(tabId) ?? 'default'}:${page.origin}`;
  } catch { return null; }
}

function applySiteZoom(tabId: string, el: WebviewEl) {
  let factor = 1;
  try {
    const key = zoomKey(tabId, el.getURL?.() ?? '');
    const saved = key ? Number(localStorage.getItem(key)) : 1;
    if (saved >= 0.5 && saved <= 3) factor = saved;
  } catch { /* storage or webview may not be ready */ }
  zoom.set(tabId, factor);
  try { el.setZoomFactor(factor); } catch { /* wait for dom-ready */ }
}

function ready(wv: WebviewEl, fn: () => void) {
  try {
    wv.getURL?.();
    fn();
  } catch {
    wv.addEventListener('dom-ready', () => fn(), { once: true });
  }
}

export function registerWebview(tabId: string, el: WebviewEl | null, profileId = 'default') {
  if (!el) {
    webviews.delete(tabId);
    return;
  }
  webviews.set(tabId, el);
  zoomProfiles.set(tabId, profileId);
  const apply = () => applySiteZoom(tabId, el);
  zoomListeners.set(tabId, apply);
  el.addEventListener('dom-ready', apply);
  el.addEventListener('did-navigate', apply);
  ready(el, apply);
}

export function unregisterWebview(tabId: string) {
  const el = webviews.get(tabId);
  const listener = zoomListeners.get(tabId);
  if (el && listener) {
    el.removeEventListener('dom-ready', listener);
    el.removeEventListener('did-navigate', listener);
  }
  zoomListeners.delete(tabId);
  zoomProfiles.delete(tabId);
  zoom.delete(tabId);
  webviews.delete(tabId);
}

export function getWebview(tabId: string) {
  return webviews.get(tabId);
}

export async function checkPasskeyAuthenticator(tabId: string): Promise<{ available: boolean; message: string }> {
  const wv = webviews.get(tabId);
  if (!wv) return { available: false, message: 'Open a secure website first, then check again.' };
  if (!(wv.getURL?.() ?? '').startsWith('https://')) return { available: false, message: 'Passkey checks require HTTPS. Open the sign-in site, then check again.' };
  if (!wv.executeJavaScript) return { available: false, message: 'This page cannot be checked right now.' };
  try {
    const rawSupport = await wv.executeJavaScript(`(async () => {
      const pkc = window.PublicKeyCredential;
      if (!pkc) return { webauthn: false, conditional: false, platform: false };
      const [conditional, platform] = await Promise.all([
        typeof pkc.isConditionalMediationAvailable === 'function'
          ? pkc.isConditionalMediationAvailable().catch(() => false)
          : Promise.resolve(false),
        typeof pkc.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
          ? pkc.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)
          : Promise.resolve(false),
      ]);
      return { webauthn: true, conditional: conditional === true, platform: platform === true };
    })()`);
    const support = rawSupport as { webauthn: boolean; conditional: boolean; platform: boolean } | null;
    if (!support?.webauthn) return { available: false, message: 'This page does not expose WebAuthn passkeys.' };
    if (support.conditional) return { available: true, message: 'Passkey autofill is available here. If this site supports it, choose your saved passkey from the sign-in field.' };
    if (support.platform) return { available: true, message: 'A device authenticator is available. This site may offer passkeys through its sign-in flow.' };
    return { available: false, message: 'No platform authenticator or conditional passkey autofill was reported. A security key or external passkey provider may still work.' };
  } catch { return { available: false, message: 'The current site could not be checked.' }; }
}

export function navigateWebview(tabId: string, url: string) {
  const wv = webviews.get(tabId);
  if (!wv || url.startsWith('vesper://')) return;
  ready(wv, () => {
    try {
      const current = wv.getURL?.() ?? '';
      if (current === url) return;
      if (wv.loadURL) wv.loadURL(url);
      else wv.src = url;
    } catch {
      wv.src = url;
    }
  });
}

export function reloadWebview(tabId: string) {
  if (isRustShell()) { void nativeTabAction(tabId, 'reload').catch(console.error); return; }
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.reload());
}

export function stopWebview(tabId: string) {
  if (isRustShell()) { void nativeTabAction(tabId, 'stop').catch(console.error); return; }
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.stop());
}

export function goBackWebview(tabId: string) {
  if (isRustShell()) { void nativeTabAction(tabId, 'back').catch(console.error); return; }
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => { if (wv.canGoBack()) wv.goBack(); });
}

export function goForwardWebview(tabId: string) {
  if (isRustShell()) { void nativeTabAction(tabId, 'forward').catch(console.error); return; }
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => { if (wv.canGoForward()) wv.goForward(); });
}

export function muteWebview(tabId: string, muted: boolean) {
  if (isRustShell()) { void invoke('native_tab_mute', { tabId, muted }).catch(console.error); return; }
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.setAudioMuted(muted));
}

export function findInWebview(tabId: string, query: string, options?: FindOptions) {
  if (isRustShell()) {
    void invoke('native_tab_find', { tabId, query, backwards: options?.forward === false }).catch(console.error);
    return;
  }
  const wv = webviews.get(tabId);
  if (!wv) return;
  ready(wv, () => {
    if (!query) {
      wv.stopFindInPage('clearSelection');
      return;
    }
    wv.findInPage(query, options);
  });
}

export function stopFindInWebview(tabId: string) {
  if (isRustShell()) {
    void invoke('native_tab_find', { tabId, query: '', backwards: false }).catch(console.error);
    return;
  }
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.stopFindInPage('clearSelection'));
}

export function onFoundInPage(tabId: string, cb: (active: number, total: number) => void) {
  foundListeners.set(tabId, cb);
  return () => {
    if (foundListeners.get(tabId) === cb) foundListeners.delete(tabId);
  };
}

export function emitFoundInPage(tabId: string, active: number, total: number) {
  foundListeners.get(tabId)?.(active, total);
}

export function adjustZoom(tabId: string, delta: number) {
  const next = Math.round(Math.min(3, Math.max(0.5, (zoom.get(tabId) ?? 1) + delta)) * 10) / 10;
  zoom.set(tabId, next);
  if (isRustShell()) {
    void invoke('native_tab_zoom', { tabId, factor: next }).catch(console.error);
    return next;
  }
  const wv = webviews.get(tabId);
  if (wv) {
    ready(wv, () => wv.setZoomFactor(next));
    try {
      const key = zoomKey(tabId, wv.getURL?.() ?? '');
      if (key) localStorage.setItem(key, String(next));
    } catch { /* keep the current tab zoom */ }
  }
  return next;
}

export function resetZoom(tabId: string) {
  adjustZoom(tabId, 1 - (zoom.get(tabId) ?? 1));
}

export async function togglePictureInPicture(tabId: string): Promise<string> {
  if (isRustShell()) {
    try { return await invoke<string>('native_tab_pip', { tabId }); }
    catch { return 'Picture-in-picture could not be opened on this page.'; }
  }
  const view = webviews.get(tabId);
  if (!view?.executeJavaScript) return 'Open a video page first.';
  try {
    return String(await view.executeJavaScript(`(async () => {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return 'Picture-in-picture closed.';
      }
      if (!document.pictureInPictureEnabled) return 'Picture-in-picture is unavailable on this page.';
      const videos = [...document.querySelectorAll('video')].filter(v => v.readyState >= 2 && !v.disablePictureInPicture);
      videos.sort((a, b) => Number(b.paused === false) - Number(a.paused === false) ||
        b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
      if (!videos[0]) return 'No compatible video is ready on this page.';
      await videos[0].requestPictureInPicture();
      return 'Picture-in-picture opened.';
    })()`, true));
  } catch (error) {
    return error instanceof Error
      ? `Picture-in-picture could not be opened (${error.message}). Try the video’s own controls.`
      : 'Picture-in-picture could not be opened on this page.';
  }
}

export function openDevTools(tabId: string) {
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.openDevTools());
}
