export interface ClearableSessionData {
  clearStorageData(options: { storages: ('cookies' | 'filesystem' | 'indexdb' | 'localstorage' | 'serviceworkers' | 'cachestorage')[] }): Promise<void>;
  clearCache(): Promise<void>;
  clearAuthCache(): Promise<void>;
}

export async function clearSessionSiteData(ses: ClearableSessionData): Promise<void> {
  await ses.clearStorageData({
    storages: ['cookies', 'filesystem', 'indexdb', 'localstorage', 'serviceworkers', 'cachestorage'],
  });
  await ses.clearCache();
  await ses.clearAuthCache();
}
