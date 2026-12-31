import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateDefaultAppearance, VESPER_GOLD_APPEARANCE } from '../src/lib/appearanceThemes';
import type { BrowserSettings } from '../src/types/browser';

const legacy = {
  theme: 'obsidian-violet', sidebarMaterial: 'vesper-plum', sidebarColor: '#2e223e',
  windowColor: '', adaptiveWindow: true, colorHarmony: 0, accentColor: '#bd86ff',
  grainStrength: 30, sidebarOpacity: 72,
} as BrowserSettings;

test('stock violet appearance migrates to gold without changing other preferences', () => {
  const migrated = migrateDefaultAppearance(legacy);
  assert.deepEqual(migrated, { ...legacy, ...VESPER_GOLD_APPEARANCE });
  assert.equal(migrateDefaultAppearance(migrated), migrated);
  assert.equal(legacy.theme, 'obsidian-violet');
});

test('customized appearances are preserved', () => {
  for (const changes of [
    { accentColor: '#ff0000' }, { sidebarColor: '#123456' },
    { windowColor: '#202020', adaptiveWindow: false }, { colorHarmony: 20 },
    { sidebarMaterial: 'solid-color' as const }, { theme: 'vesper-ocean' as const },
  ]) {
    const custom = { ...legacy, ...changes };
    assert.equal(migrateDefaultAppearance(custom), custom);
  }
});
