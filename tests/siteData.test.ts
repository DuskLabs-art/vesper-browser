import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSessionSiteData } from '../electron/siteData';

test('clearing site data removes website storage, cache, and cached auth in order', async () => {
  const calls: string[] = [];
  await clearSessionSiteData({
    clearStorageData: async ({ storages }) => {
      calls.push(`storage:${storages.join(',')}`);
    },
    clearCache: async () => { calls.push('cache'); },
    clearAuthCache: async () => { calls.push('auth'); },
  });
  assert.deepEqual(calls, [
    'storage:cookies,filesystem,indexdb,localstorage,serviceworkers,cachestorage',
    'cache',
    'auth',
  ]);
});

test('site data clearing does not report success if clearing fails', async () => {
  await assert.rejects(() => clearSessionSiteData({
    clearStorageData: async () => { throw new Error('blocked'); },
    clearCache: async () => {},
    clearAuthCache: async () => {},
  }), /blocked/);
});
