import { invoke, isTauri } from '@tauri-apps/api/core';
import { createContext } from 'react';

export const isRustShell = isTauri;
export const hasNativeDownloadControls = () => isRustShell() && /Windows/i.test(navigator.userAgent);
export const NativeViewportSuspended = createContext(false);

export function nativeTabAction(tabId: string, action: 'back' | 'forward' | 'reload' | 'stop') {
  return invoke<void>('native_tab_action', { tabId, action });
}
