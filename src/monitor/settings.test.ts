// Settings persistence (R3): ONLY the base URL persists — the entry list must
// never touch storage. Exact key, exact default, guarded against throwing
// storage (privacy modes).
import { BASE_URL_STORAGE_KEY, DEFAULT_BASE_URL, loadStoredBaseUrl, saveStoredBaseUrl } from './settings';

// Map-backed fake Storage recording every key it was asked for.
function fakeStorage(initial: Record<string, string> = {}) {
    const map = new Map<string, string>(Object.entries(initial));
    const requestedKeys: string[] = [];
    return {
        map,
        requestedKeys,
        getItem(key: string) {
            requestedKeys.push(key);
            return map.get(key) ?? null;
        },
        setItem(key: string, value: string) {
            map.set(key, value);
        }
    };
}

describe('loadStoredBaseUrl', () => {
    it('returns the stored base URL when present', () => {
        const storage = fakeStorage({ [BASE_URL_STORAGE_KEY]: 'http://provider.local:9000' });
        expect(loadStoredBaseUrl(storage)).toBe('http://provider.local:9000');
        expect(storage.requestedKeys).toEqual([BASE_URL_STORAGE_KEY]);
    });

    it('falls back to DEFAULT_BASE_URL when nothing is stored, blank, or storage throws', () => {
        expect(DEFAULT_BASE_URL).toBe('http://localhost:8800');
        expect(loadStoredBaseUrl(fakeStorage())).toBe(DEFAULT_BASE_URL);
        expect(loadStoredBaseUrl(fakeStorage({ [BASE_URL_STORAGE_KEY]: '   ' }))).toBe(DEFAULT_BASE_URL);
        expect(
            loadStoredBaseUrl({
                getItem() {
                    throw new Error('storage blocked');
                }
            })
        ).toBe(DEFAULT_BASE_URL);
    });
});

describe('saveStoredBaseUrl', () => {
    it('writes the exact value under the exact key', () => {
        const storage = fakeStorage();
        saveStoredBaseUrl('http://provider.local:9000', storage);
        expect([...storage.map.entries()]).toEqual([[BASE_URL_STORAGE_KEY, 'http://provider.local:9000']]);
    });

    it('round-trips through loadStoredBaseUrl', () => {
        const storage = fakeStorage();
        saveStoredBaseUrl('http://provider.local:9000', storage);
        expect(loadStoredBaseUrl(storage)).toBe('http://provider.local:9000');
    });

    it('swallows a throwing setItem — the session keeps working', () => {
        expect(() =>
            saveStoredBaseUrl('http://provider.local:9000', {
                getItem: () => null,
                setItem() {
                    throw new Error('storage full');
                }
            })
        ).not.toThrow();
    });
});