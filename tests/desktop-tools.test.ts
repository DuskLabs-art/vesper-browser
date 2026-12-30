import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultShortcuts, shortcutFromEvent } from '../src/lib/desktopTools';

test('desktop shortcuts normalize keys and modifiers', () => {
  const event = (key: string, ctrlKey = false, shiftKey = false) =>
    ({ key, ctrlKey, shiftKey, altKey: false, metaKey: false }) as KeyboardEvent;
  assert.equal(shortcutFromEvent(event('a', true, true)), defaultShortcuts.tabSearch);
  assert.equal(shortcutFromEvent(event('Control', true)), '');
  assert.equal(shortcutFromEvent(event('\\', true)), defaultShortcuts.split);
});
