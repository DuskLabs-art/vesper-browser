import test from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  },
  configurable: true,
});
Object.defineProperty(globalThis, 'window', {
  value: { localStorage: globalThis.localStorage },
  configurable: true,
});

const storePromise = import('../src/store/browserStore').then(module => module.useBrowserStore);

test('sleeping tabs wake and selected closed tabs can be restored', async () => {
  const store = await storePromise;
  const first = store.getState().createTab('https://example.com');
  const second = store.getState().createTab('https://example.org');
  store.getState().updateTabState(first, { sleeping: true, deferred: true, groupName: 'Reading', volume: 40 });
  store.getState().setActiveTab(first);
  assert.equal(store.getState().tabs.find(t => t.id === first)?.sleeping, false);
  assert.equal(store.getState().tabs.find(t => t.id === first)?.deferred, false);
  store.getState().closeTab(first);
  store.getState().closeTab(second);
  store.getState().reopenClosedTab(first);
  assert.equal(store.getState().activeTabId, first);
  assert.equal(store.getState().tabs.find(t => t.id === first)?.groupName, 'Reading');
  assert.equal(store.getState().tabs.find(t => t.id === first)?.volume, 40);
});

test('tabs can be pinned, reordered, closed and restored', async () => {
  const store = await storePromise;
  const first = store.getState().createTab();
  const second = store.getState().createTab();
  store.getState().moveTab(second, first);
  assert.ok(store.getState().tabs.findIndex(tab => tab.id === second) < store.getState().tabs.findIndex(tab => tab.id === first));
  store.getState().togglePin(first);
  assert.equal(store.getState().tabs.find(tab => tab.id === first)?.pinned, true);
  store.getState().closeTab(second);
  store.getState().reopenClosedTab();
  assert.equal(store.getState().activeTabId, second);
});

test('bookmarks can be reordered and history stays unique', async () => {
  const store = await storePromise;
  store.getState().addBookmark('https://example.com', 'Example');
  store.getState().addBookmark('https://example.org', 'Other');
  const [first, second] = store.getState().bookmarks;
  store.getState().reorderBookmark(second.id, first.id);
  assert.equal(store.getState().bookmarks[0].id, second.id);
  const item = { url: 'https://example.com', title: 'Example', visitedAt: 1 };
  store.getState().addHistoryItem(item);
  store.getState().addHistoryItem({ ...item, visitedAt: 2 });
  assert.equal(store.getState().history.filter(entry => entry.url === item.url).length, 1);
});

test('download progress updates the existing item', async () => {
  const store = await storePromise;
  const id = store.getState().addDownload({
    fileName: 'sample.txt', url: 'https://example.com/sample.txt',
    totalBytes: 100, receivedBytes: 0, state: 'progressing', savePath: '', startTime: 1,
  });
  store.getState().updateDownload(id, { receivedBytes: 100, state: 'completed' });
  assert.equal(store.getState().downloads.find(item => item.id === id)?.receivedBytes, 100);
});
