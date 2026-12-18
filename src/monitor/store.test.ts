// Store semantics (R3): snapshot-replace, entry-append with id dedup, display
// cap, newest-first projection, reset-on-new-store. All assertions are exact.
import { createMonitorStore } from './store';
import { MONITOR_DISPLAY_LIMIT } from './types';
import type { MonitorEntry } from './types';

// Contract-shaped fixture factory: every field explicit, `over` patches one.
const entry = (id: number, over: Partial<MonitorEntry> = {}): MonitorEntry => ({
    id,
    at: '2026-12-19T00:00:00.000Z',
    endpoint: 'chat/completions',
    model: 'test-model',
    status: 200,
    durationMs: 42,
    request: { prompt: `p${id}` },
    response: { text: `r${id}` },
    truncated: false,
    ...over
});

const ids = (entries: MonitorEntry[]): number[] => entries.map(e => e.id);

describe('createMonitorStore', () => {
    it('a brand-new store displays an empty list (reset-on-open semantics)', () => {
        expect(createMonitorStore().display()).toEqual([]);
    });

    it('defaults its limit to MONITOR_DISPLAY_LIMIT (100)', () => {
        expect(createMonitorStore().limit).toBe(MONITOR_DISPLAY_LIMIT);
        expect(MONITOR_DISPLAY_LIMIT).toBe(100);
    });

    it('snapshot REPLACES the list and display() projects newest-first', () => {
        const store = createMonitorStore();
        // Wire order is newest-last (contract), display order newest-first.
        store.snapshot([entry(1), entry(2), entry(3)]);
        expect(ids(store.display())).toEqual([3, 2, 1]);
        // A second snapshot fully replaces the first — no merge.
        store.snapshot([entry(7)]);
        expect(ids(store.display())).toEqual([7]);
    });

    it('entry events APPEND after a snapshot', () => {
        const store = createMonitorStore();
        store.snapshot([entry(1), entry(2)]);
        store.append(entry(3));
        expect(ids(store.display())).toEqual([3, 2, 1]);
    });

    it('append keeps only the newest `limit` entries', () => {
        const store = createMonitorStore(3);
        for (let id = 1; id <= 5; id++) store.append(entry(id));
        expect(ids(store.display())).toEqual([5, 4, 3]);
    });

    it('snapshot keeps only the newest `limit` rows', () => {
        const store = createMonitorStore(3);
        store.snapshot([entry(1), entry(2), entry(3), entry(4), entry(5)]);
        expect(ids(store.display())).toEqual([5, 4, 3]);
    });

    it('caps the default 100-entry display exactly (ids 51..150 appended)', () => {
        const store = createMonitorStore();
        for (let id = 1; id <= 150; id++) store.append(entry(id));
        const display = store.display();
        expect(display.length).toBe(100);
        expect(ids(display)).toEqual(Array.from({ length: 100 }, (_, index) => 150 - index));
    });

    it('append ignores an entry whose id is already held (replay-safe)', () => {
        const store = createMonitorStore();
        store.append(entry(1, { model: 'first' }));
        store.append(entry(1, { model: 'replay' }));
        expect(store.display()).toEqual([entry(1, { model: 'first' })]);
    });

    it('append after snapshot ignores ids the snapshot already delivered', () => {
        const store = createMonitorStore();
        store.snapshot([entry(1), entry(2)]);
        // Late/replayed entry event for an id the snapshot carried: no duplicate.
        store.append(entry(2, { model: 'replay' }));
        expect(ids(store.display())).toEqual([2, 1]);
    });

    it('reset empties the list', () => {
        const store = createMonitorStore();
        store.snapshot([entry(1), entry(2)]);
        store.append(entry(3));
        store.reset();
        expect(store.display()).toEqual([]);
    });

    it('display() hands back a copy — mutating it cannot corrupt the store', () => {
        const store = createMonitorStore();
        store.snapshot([entry(1), entry(2)]);
        const view = store.display();
        view.pop();
        expect(ids(store.display())).toEqual([2, 1]);
    });

    it('passes request/response payloads through untouched (object AND string)', () => {
        const store = createMonitorStore();
        const objectEntry = entry(1, { response: { choices: [{ text: 'ok' }] } });
        const stringEntry = entry(2, { response: 'raw text body', truncated: true });
        store.snapshot([objectEntry, stringEntry]);
        expect(store.display()).toEqual([stringEntry, objectEntry]);
        expect(store.display()[0].response).toBe('raw text body');
        expect(store.display()[0].truncated).toBe(true);
    });
});