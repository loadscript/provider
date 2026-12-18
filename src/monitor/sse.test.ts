// SSE client (R3): URL composition, contract frame parsing, lifecycle/status
// wiring — driven by a fake EventSource, no network, no happy-dom EventSource.
import { monitorStreamUrl, openMonitorStream, parseEntryData, parseSnapshotData } from './sse';
import type { MonitorEventSourceLike } from './sse';
import type { MonitorEntry } from './types';

const MONITOR_URL = 'http://localhost:8800/providers/private/v1/monitor';

// Contract-shaped fixture factory: every field explicit, `over` patches one.
const entry = (id: number, over: Partial<MonitorEntry> = {}): MonitorEntry => ({
    id,
    at: '2026-12-19T00:00:00.000Z',
    endpoint: 'responses',
    model: 'test-model',
    status: 201,
    durationMs: 7,
    request: { input: `in${id}` },
    response: { output: `out${id}` },
    truncated: false,
    ...over
});

// Fake EventSource: records the URL, collects listeners, exposes emit().
class FakeEventSource {
    url: string;
    closed = false;
    private readonly listeners = new Map<string, Array<(event: { data: string }) => void>>();

    constructor(url: string) {
        this.url = url;
    }

    addEventListener(type: string, listener: (event: { data: string }) => void) {
        const existing = this.listeners.get(type) ?? [];
        existing.push(listener);
        this.listeners.set(type, existing);
    }

    close() {
        this.closed = true;
    }

    emit(type: string, data = ''): void {
        for (const listener of this.listeners.get(type) ?? []) listener({ data });
    }
}

// Collector for handler calls so assertions are exact (full call sequences).
function collector<T>() {
    const calls: T[] = [];
    return { calls, push: (value: T) => calls.push(value) };
}

// Wrap a factory in a real constructor (arrow functions are not constructible;
// `openMonitorStream` invokes the injected ctor with `new`). The produced
// instance is handed back through `onInstance` so tests can drive/inspect it.
function eventSourceCtor(
    onInstance: (source: FakeEventSource) => void
): new (url: string) => MonitorEventSourceLike {
    return function (url: string) {
        const source = new FakeEventSource(url);
        onInstance(source);
        return source;
    } as unknown as new (url: string) => MonitorEventSourceLike;
}

describe('monitorStreamUrl', () => {
    it('appends the contract route to a provider base', () => {
        expect(monitorStreamUrl('http://localhost:8800')).toBe(MONITOR_URL);
    });

    it('strips trailing slashes and surrounding whitespace', () => {
        expect(monitorStreamUrl('http://localhost:8800/')).toBe(MONITOR_URL);
        expect(monitorStreamUrl('http://localhost:8800///')).toBe(MONITOR_URL);
        expect(monitorStreamUrl('  http://localhost:8800  ')).toBe(MONITOR_URL);
    });

    it('an empty/blank base yields the same-origin relative route (dev proxy)', () => {
        expect(monitorStreamUrl('')).toBe('/providers/private/v1/monitor');
        expect(monitorStreamUrl('   ')).toBe('/providers/private/v1/monitor');
    });
});

describe('parseSnapshotData', () => {
    it('parses the contract {"entries":[…]} frame, preserving wire order', () => {
        const first = entry(1);
        const second = entry(2);
        expect(parseSnapshotData(JSON.stringify({ entries: [first, second] }))).toEqual([first, second]);
    });

    it('a valid EMPTY snapshot returns [] (valid replace), not null', () => {
        expect(parseSnapshotData(JSON.stringify({ entries: [] }))).toEqual([]);
    });

    it('drops invalid rows but keeps valid ones', () => {
        const valid = entry(1);
        const data = JSON.stringify({
            entries: [valid, { id: 'not-a-number' }, null, 42, { ...valid, truncated: 'yes' }, valid]
        });
        expect(parseSnapshotData(data)).toEqual([valid, valid]);
    });

    it('malformed frames return null: bad JSON, non-object, entries not an array', () => {
        expect(parseSnapshotData('not json')).toBeNull();
        expect(parseSnapshotData('"a string"')).toBeNull();
        expect(parseSnapshotData('{"entries": 5}')).toBeNull();
        expect(parseSnapshotData('{}')).toBeNull();
    });
});

describe('parseEntryData', () => {
    it('parses one contract entry frame exactly', () => {
        const value = entry(9, { response: 'raw text body', truncated: true });
        expect(parseEntryData(JSON.stringify(value))).toEqual(value);
    });

    it('malformed frames return null: bad JSON, missing fields, wrong types', () => {
        expect(parseEntryData('nope')).toBeNull();
        expect(parseEntryData('null')).toBeNull();
        const { truncated: _omitted, ...withoutTruncated } = entry(1);
        expect(parseEntryData(JSON.stringify(withoutTruncated))).toBeNull();
        expect(parseEntryData(JSON.stringify({ ...entry(1), status: '200' }))).toBeNull();
    });
});

describe('openMonitorStream', () => {
    it('dials the composed URL and reports connecting → open → closed exactly', () => {
        const statuses = collector<string>();
        const snapshots = collector<MonitorEntry[]>();
        const entries = collector<MonitorEntry>();
        let source!: FakeEventSource;
        const stream = openMonitorStream(
            'http://localhost:8800',
            {
                onSnapshot: snapshots.push,
                onEntry: entries.push,
                onStatus: statuses.push
            },
            eventSourceCtor(instance => {
                source = instance;
            })
        );

        expect(source.url).toBe(MONITOR_URL);
        expect(statuses.calls).toEqual(['connecting']);

        source.emit('open');
        source.emit('error');
        expect(statuses.calls).toEqual(['connecting', 'open', 'closed']);

        stream.close();
        expect(source.closed).toBe(true);
    });

    it('routes a snapshot frame to onSnapshot (newest-last wire order) and entry frames to onEntry', () => {
        const statuses = collector<string>();
        const snapshots = collector<MonitorEntry[]>();
        const entries = collector<MonitorEntry>();
        let source!: FakeEventSource;
        openMonitorStream(
            'http://localhost:8800',
            { onSnapshot: snapshots.push, onEntry: entries.push, onStatus: statuses.push },
            eventSourceCtor(instance => {
                source = instance;
            })
        );

        const first = entry(1);
        const second = entry(2, { endpoint: 'chat/completions', status: 500, response: 'boom' });
        source.emit('snapshot', JSON.stringify({ entries: [first, second] }));
        source.emit('entry', JSON.stringify(second));

        expect(snapshots.calls).toEqual([[first, second]]);
        expect(entries.calls).toEqual([second]);
        expect(entries.calls[0].response).toBe('boom');
        expect(statuses.calls).toEqual(['connecting']);
    });

    it('a valid empty snapshot still replaces the list (onSnapshot([]))', () => {
        const snapshots = collector<MonitorEntry[]>();
        let source!: FakeEventSource;
        openMonitorStream(
            '',
            { onSnapshot: snapshots.push, onEntry: () => undefined, onStatus: () => undefined },
            eventSourceCtor(instance => {
                source = instance;
            })
        );

        source.emit('snapshot', JSON.stringify({ entries: [] }));
        expect(snapshots.calls).toEqual([[]]);
    });

    it('malformed frames are ignored silently — no handler call, no throw', () => {
        const snapshots = collector<MonitorEntry[]>();
        const entries = collector<MonitorEntry>();
        let source!: FakeEventSource;
        openMonitorStream(
            '',
            { onSnapshot: snapshots.push, onEntry: entries.push, onStatus: () => undefined },
            eventSourceCtor(instance => {
                source = instance;
            })
        );

        source.emit('snapshot', 'garbage{');
        source.emit('snapshot', '{"entries": 5}');
        source.emit('entry', 'garbage{');
        source.emit('entry', JSON.stringify({ id: 1 }));

        expect(snapshots.calls).toEqual([]);
        expect(entries.calls).toEqual([]);
    });
});