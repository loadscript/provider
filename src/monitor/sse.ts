// The SSE client for the provider monitor route + pure frame parsers.
//
// Contract (fixed with packages/typecrate/provider):
//   GET {base}/providers/private/v1/monitor → text/event-stream
//   on connect: one `event: snapshot`, data {"entries":[…]} (newest last)
//   then:      one `event: entry` per new capture.
//
// EventSource reconnects on its own; each reconnect re-delivers the snapshot,
// which the store treats as a full replace — that is the resync strategy.
import { MONITOR_ROUTE } from './types';
import type { MonitorEntry } from './types';

// Lifecycle of the stream as the UI reports it: 'connecting' from open until
// the first 'open' event; 'closed' on any 'error' event (EventSource retries in
// the background, so 'closed' here means "not currently connected", not dead).
export type MonitorStreamStatus = 'connecting' | 'open' | 'closed';

export type MonitorStreamHandlers = {
    onSnapshot(entries: MonitorEntry[]): void;
    onEntry(entry: MonitorEntry): void;
    onStatus(status: MonitorStreamStatus): void;
};

// The minimal EventSource surface this client uses. The real `EventSource`
// satisfies it structurally; tests inject a fake of this shape.
export type MonitorEventSourceLike = {
    addEventListener(type: 'snapshot' | 'entry' | 'open' | 'error', listener: (event: { data: string }) => void): void;
    close(): void;
};

export type MonitorStream = {
    close(): void;
};

// Compose the stream URL from a user-supplied provider base. Trims whitespace
// and strips trailing slashes; an EMPTY base yields the relative route so the
// page stays same-origin (the Vite dev proxy serves `/providers` on :4700).
export function monitorStreamUrl(baseUrl: string): string {
    const base = baseUrl.trim().replace(/\/+$/, '');
    return base ? `${base}${MONITOR_ROUTE}` : MONITOR_ROUTE;
}

// Scalar shape check shared by both parsers: id/at/model/status/durationMs and
// the truncated flag must be well-typed; request/response are any JSON value
// (response may also be a string) and are passed through untouched.
function isShapeValid(value: Record<string, unknown>): boolean {
    return (
        typeof value.id === 'number' &&
        typeof value.at === 'string' &&
        typeof value.endpoint === 'string' &&
        typeof value.model === 'string' &&
        typeof value.status === 'number' &&
        typeof value.durationMs === 'number' &&
        typeof value.truncated === 'boolean' &&
        'request' in value &&
        'response' in value
    );
}

// Parse one `snapshot` frame's data. Returns the validated rows (possibly an
// EMPTY array — a valid empty snapshot means "provider holds nothing" and must
// still replace the list), or null when the frame is malformed (bad JSON,
// non-object, non-array entries). Invalid ROWS inside a valid frame are dropped;
// a malformed frame is ignored by the caller, never thrown, so one bad message
// cannot kill the live stream.
export function parseSnapshotData(data: string): MonitorEntry[] | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(data);
    } catch {
        return null;
    }
    if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { entries?: unknown }).entries)) {
        return null;
    }
    const rows = (parsed as { entries: unknown[] }).entries;
    const entries: MonitorEntry[] = [];
    for (const row of rows) {
        if (typeof row === 'object' && row !== null && isShapeValid(row as Record<string, unknown>)) {
            entries.push(row as unknown as MonitorEntry);
        }
    }
    return entries;
}

// Parse one `entry` frame's data. Malformed frames yield null (ignored).
export function parseEntryData(data: string): MonitorEntry | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(data);
    } catch {
        return null;
    }
    if (typeof parsed !== 'object' || parsed === null || !isShapeValid(parsed as Record<string, unknown>)) {
        return null;
    }
    return parsed as unknown as MonitorEntry;
}

// Open the monitor stream against `baseUrl`. `EventSourceCtor` defaults to the
// global EventSource; tests pass a fake. Returns a handle whose close() tears
// the source down. Status order: 'connecting' immediately, then 'open'/'closed'
// driven by the source's lifecycle events.
export function openMonitorStream(
    baseUrl: string,
    handlers: MonitorStreamHandlers,
    EventSourceCtor: new (url: string) => MonitorEventSourceLike = EventSource as unknown as new (
        url: string
    ) => MonitorEventSourceLike
): MonitorStream {
    handlers.onStatus('connecting');
    const source = new EventSourceCtor(monitorStreamUrl(baseUrl));

    source.addEventListener('open', () => handlers.onStatus('open'));
    source.addEventListener('error', () => handlers.onStatus('closed'));
    source.addEventListener('snapshot', event => {
        const entries = parseSnapshotData(event.data);
        // null = malformed frame (ignored); [] = valid empty snapshot (replace).
        if (entries !== null) handlers.onSnapshot(entries);
    });
    source.addEventListener('entry', event => {
        const entry = parseEntryData(event.data);
        if (entry) handlers.onEntry(entry);
    });

    return {
        close() {
            source.close();
        }
    };
}