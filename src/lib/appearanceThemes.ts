import type { BrowserSettings } from '../types/browser';

export const VESPER_GOLD_APPEARANCE = {
  theme: 'vesper-gold',
  sidebarMaterial: 'vesper-gold',
  sidebarColor: '#25282a',
  windowColor: '#141719',
  adaptiveWindow: false,
  accentColor: '#dda563',
} as const satisfies Partial<BrowserSettings>;

// Only replace the old stock appearance. Explicitly customized palettes stay intact.
export function migrateDefaultAppearance(settings: BrowserSettings): BrowserSettings {
  const isLegacyDefault = settings.theme === 'obsidian-violet'
    && settings.sidebarMaterial === 'vesper-plum'
    && settings.sidebarColor.toLowerCase() === '#2e223e'
    && !settings.windowColor
    && settings.adaptiveWindow === true
    && settings.colorHarmony === 0
    && settings.accentColor.toLowerCase() === '#bd86ff';
  return isLegacyDefault ? { ...settings, ...VESPER_GOLD_APPEARANCE } : settings;
}
