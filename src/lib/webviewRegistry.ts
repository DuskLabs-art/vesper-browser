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
  executeJavaScript?: (code: string) => Promise<unknown>;
};

const webviews = new Map<string, WebviewEl>();
const zoom = new Map<string, number>();
const foundListeners = new Map<string, (active: number, total: number) => void>();

function ready(wv: WebviewEl, fn: () => void) {
  try {
    wv.getURL?.();
    fn();
  } catch {
    wv.addEventListener('dom-ready', () => fn(), { once: true });
  }
}

export function registerWebview(tabId: string, el: WebviewEl | null) {
  if (!el) {
    webviews.delete(tabId);
    return;
  }
  webviews.set(tabId, el);
  const factor = zoom.get(tabId) ?? 1;
  ready(el, () => {
    try { el.setZoomFactor(factor); } catch { /* not attached yet */ }
  });
}

export function unregisterWebview(tabId: string) {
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
    const available = await wv.executeJavaScript(`(async () => { if (!window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) return false; return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); })()`);
    return available === true
      ? { available: true, message: 'A platform authenticator is available. Use the website’s normal passkey sign-in or setup flow.' }
      : { available: false, message: 'No platform authenticator was reported. A security key or another passkey provider may still work.' };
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
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.reload());
}

export function stopWebview(tabId: string) {
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.stop());
}

export function goBackWebview(tabId: string) {
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => { if (wv.canGoBack()) wv.goBack(); });
}

export function goForwardWebview(tabId: string) {
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => { if (wv.canGoForward()) wv.goForward(); });
}

export function muteWebview(tabId: string, muted: boolean) {
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.setAudioMuted(muted));
}

export function findInWebview(tabId: string, query: string, options?: FindOptions) {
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
  const next = Math.min(3, Math.max(0.5, (zoom.get(tabId) ?? 1) + delta));
  zoom.set(tabId, next);
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.setZoomFactor(next));
  return next;
}

export function resetZoom(tabId: string) {
  zoom.set(tabId, 1);
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.setZoomFactor(1));
}

export function openDevTools(tabId: string) {
  const wv = webviews.get(tabId);
  if (wv) ready(wv, () => wv.openDevTools());
}
