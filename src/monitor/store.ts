// Pure in-memory entry list for the monitor UI — no DOM, no React, no storage.
//
// MEMORY SEMANTICS (the contract): the list lives ONLY here (module state held
// by the React tree). Nothing persists it, so closing/reloading the page and
// opening it again starts empty; the base URL is the single persisted setting
// (src/monitor/settings.ts).
//
// SSE resync: a `snapshot` event REPLACES the whole list, `entry` events APPEND.
// EventSource auto-reconnect therefore re-sends a snapshot and the list
// naturally re-syncs — no manual reconciliation needed. `append` additionally
// ignores entries whose id is already present, so a replayed/duplicated entry
// event can never double an id.
import { MONITOR_DISPLAY_LIMIT } from './types';
import type { MonitorEntry } from './types';

export type MonitorStore = {
    // The display cap in force for this store instance.
    limit: number;
    // Replace the list with `entries` (wire order: newest last), capped.
    snapshot(entries: MonitorEntry[]): void;
    // Append one entry (newest), capped; ignores ids already held.
    append(entry: MonitorEntry): void;
    // Empty the list (new session / provider change).
    reset(): void;
    // The display list: newest FIRST, capped at `limit`. A fresh copy each call.
    display(): MonitorEntry[];
};

// Keep only the newest `limit` entries of an oldest→newest buffer.
function capToLimit(entries: MonitorEntry[], limit: number): MonitorEntry[] {
    return entries.length > limit ? entries.slice(entries.length - limit) : entries;
}

export function createMonitorStore(limit: number = MONITOR_DISPLAY_LIMIT): MonitorStore {
    // Internal buffer in wire order (oldest → newest). `display()` reverses it.
    let entries: MonitorEntry[] = [];

    return {
        limit,
        snapshot(list) {
            entries = capToLimit([...list], limit);
        },
        append(entry) {
            // Id-dedup: SSE replays (or a hand-rolled retry) must not duplicate.
            if (entries.some(existing => existing.id === entry.id)) return;
            entries = capToLimit([...entries, entry], limit);
        },
        reset() {
            entries = [];
        },
        display() {
            // Copy + reverse: callers may freely sort/mutate the result without
            // corrupting the store buffer.
            return [...entries].reverse();
        }
    };
}