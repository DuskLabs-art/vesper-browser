export const defaultShortcuts = {
  newTab: 'Ctrl+T',
  closeTab: 'Ctrl+W',
  reopenTab: 'Ctrl+Shift+T',
  tabSearch: 'Ctrl+Shift+A',
  commands: 'Ctrl+K',
  split: 'Ctrl+\\',
  downloads: 'Ctrl+J',
  reader: 'Ctrl+Shift+R',
  find: 'Ctrl+F',
  sidebar: 'Ctrl+B',
  address: 'Ctrl+L',
  bookmark: 'Ctrl+D',
  history: 'Ctrl+H',
  bookmarks: 'Ctrl+Shift+B',
  settings: 'Ctrl+,',
  back: 'Alt+ArrowLeft',
  forward: 'Alt+ArrowRight',
  nextTab: 'Ctrl+Tab',
  previousTab: 'Ctrl+Shift+Tab',
  reload: 'Ctrl+R',
} as const;

export type ShortcutAction = keyof typeof defaultShortcuts;
export type ShortcutMap = Record<ShortcutAction, string>;
export const shortcutLabels: Record<ShortcutAction, string> = {
  newTab: 'New tab', closeTab: 'Close tab', reopenTab: 'Reopen closed tab',
  tabSearch: 'Search tabs', commands: 'Quick commands', split: 'Split view',
  downloads: 'Downloads', reader: 'Reader mode',
  find: 'Find in page', sidebar: 'Toggle sidebar', address: 'Focus address bar',
  bookmark: 'Bookmark page', history: 'History', bookmarks: 'Bookmarks', settings: 'Settings',
  back: 'Back', forward: 'Forward', nextTab: 'Next tab', previousTab: 'Previous tab', reload: 'Reload',
};
export function readShortcuts(): ShortcutMap {
  try {
    const saved = JSON.parse(localStorage.getItem('vesper_desktop_shortcuts') || '{}');
    return { ...defaultShortcuts, ...saved };
  } catch { return { ...defaultShortcuts }; }
}
export function shortcutFromEvent(event: KeyboardEvent): string {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return '';
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift',
    event.metaKey && 'Meta', key].filter(Boolean).join('+');
}
export function requestReader() {
  window.dispatchEvent(new Event('vesper:reader'));
}
