// Persistence for the ONE setting that survives a page close: the provider base
// URL. The entry list is deliberately NOT persisted here (see store.ts) —
// closing/reopening the UI must start with an empty monitor.
export const BASE_URL_STORAGE_KEY = 'loadscript-provider:baseUrl';

// The typecrate provider's default listener (packages/typecrate/provider, env
// PORT overrides). The input's placeholder and the empty-storage default.
export const DEFAULT_BASE_URL = 'http://localhost:8800';

// Read-only Storage surface (tests pass a fake; localStorage satisfies it).
type StorageLike = {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
};

// localStorage can throw on read/write in some privacy modes — every access is
// guarded so the monitor UI still boots when storage is unavailable.
export function loadStoredBaseUrl(storage: StorageLike | undefined = globalThis.localStorage): string {
    try {
        const stored = storage?.getItem(BASE_URL_STORAGE_KEY);
        return stored && stored.trim() ? stored : DEFAULT_BASE_URL;
    } catch {
        return DEFAULT_BASE_URL;
    }
}

export function saveStoredBaseUrl(baseUrl: string, storage: StorageLike | undefined = globalThis.localStorage): void {
    try {
        storage?.setItem(BASE_URL_STORAGE_KEY, baseUrl);
    } catch {
        // Storage full/blocked: the session keeps working, the setting just
        // does not persist.
    }
}