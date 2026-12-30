import test from 'node:test';
import assert from 'node:assert/strict';

test('legacy downloads are removed from memory and persisted storage', async () => {
  const values = new Map<string, string>();
  values.set('vesper-browser-state', JSON.stringify({
    version: 0,
    state: {
      downloads: [{ id: 'old', fileName: 'old.zip', state: 'cancelled' }],
      profileSnapshots: {},
    },
  }));
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
  const { useBrowserStore } = await import('../src/store/browserStore');
  await new Promise<void>(resolve => queueMicrotask(resolve));
  assert.deepEqual(useBrowserStore.getState().downloads, []);
  const persisted = JSON.parse(storage.getItem('vesper-browser-state')!);
  assert.deepEqual(persisted.state.downloads, []);
  assert.equal(storage.getItem('vesper_download_history_v3'), '1');
});
