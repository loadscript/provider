// The monitor dashboard. Layout: base-URL form + connection status on top,
// newest-first entry list below. All monitor logic lives in ./monitor (store,
// SSE client, settings) — this component only wires React state to them.
//
// MEMORY SEMANTICS: entries live in React state backed by the in-memory store
// (src/monitor/store.ts). Nothing is persisted, so a reload/reopen resets the
// list; only the base URL persists (src/monitor/settings.ts).
import React, { useEffect, useRef, useState } from 'react';
import { createMonitorStore } from './monitor/store';
import { openMonitorStream } from './monitor/sse';
import { DEFAULT_BASE_URL, loadStoredBaseUrl, saveStoredBaseUrl } from './monitor/settings';
import { MONITOR_DISPLAY_LIMIT } from './monitor/types';
import type { MonitorEntry, MonitorStreamStatus } from './monitor';
import type { MonitorStore } from './monitor/store';

// Status → dot/badge class. The label text is derived from the same union the
// SSE client reports, so a new status variant cannot render unlabeled.
const STATUS_LABEL: Record<MonitorStreamStatus, string> = {
    connecting: 'Connecting…',
    open: 'Connected',
    closed: 'Disconnected'
};

// Badge modifier for an HTTP status code: 5xx error, 4xx warning, else ok.
function statusModifier(status: number): 'ok' | 'warn' | 'error' {
    if (status >= 500) return 'error';
    if (status >= 400) return 'warn';
    return 'ok';
}

// Pretty-print a JSON value for the <pre> blocks; strings would stringify with
// quotes, so the response renderer branches on string separately.
function formatJson(value: unknown): string {
    return JSON.stringify(value, null, 2);
}

// Localized time-of-day for the entry badge; invalid timestamps fall back to
// the raw wire string rather than rendering "Invalid Date".
function formatTime(at: string): string {
    const date = new Date(at);
    return Number.isNaN(date.getTime()) ? at : date.toLocaleTimeString();
}

function EntryRow({ entry }: { entry: MonitorEntry }) {
    return (
        // <details>/<summary> gives the collapse for free — no JS state per row.
        <details className="entry">
            <summary className="entry__summary">
                <span className="entry__time">{formatTime(entry.at)}</span>
                <span className="badge">{entry.endpoint}</span>
                <span className="badge">{entry.model}</span>
                <span className={`badge badge--${statusModifier(entry.status)}`}>{entry.status}</span>
                <span className="badge">{entry.durationMs} ms</span>
                {entry.truncated && <span className="badge badge--warn">truncated</span>}
            </summary>
            <div className="entry__body">
                <h4 className="entry__section">Request</h4>
                <pre className="entry__json">{formatJson(entry.request)}</pre>
                <h4 className="entry__section">Response</h4>
                {/* String responses (contract: "JSON value or string") render as
                    raw text; anything else pretty-printed JSON. */}
                {typeof entry.response === 'string' ? (
                    <pre className="entry__json">{entry.response}</pre>
                ) : (
                    <pre className="entry__json">{formatJson(entry.response)}</pre>
                )}
            </div>
        </details>
    );
}

export function App() {
    // Committed base URL: drives the stream effect AND is what persists.
    const [baseUrl, setBaseUrl] = useState<string>(() => loadStoredBaseUrl());
    // Draft text of the input; only committed on submit so typing does not
    // tear down and reopen the stream on every keystroke.
    const [draft, setDraft] = useState<string>(baseUrl);
    const [status, setStatus] = useState<MonitorStreamStatus>('closed');
    const [entries, setEntries] = useState<MonitorEntry[]>([]);

    // One store per mount; the list is the store's display() projection.
    const storeRef = useRef<MonitorStore | null>(null);
    if (storeRef.current === null) storeRef.current = createMonitorStore(MONITOR_DISPLAY_LIMIT);
    const streamRef = useRef<{ close(): void } | null>(null);

    // (Re)connect whenever the committed base URL changes. Reset FIRST so the
    // new provider's snapshot starts a clean session — a provider switch never
    // shows the previous provider's captures next to the new one's.
    useEffect(() => {
        const store = storeRef.current!;
        // Plain function (not a hook): the effect owns this projection sync.
        const sync = () => setEntries(store.display());
        store.reset();
        sync();
        streamRef.current?.close();
        const stream = openMonitorStream(baseUrl, {
            onSnapshot(list) {
                store.snapshot(list);
                sync();
            },
            onEntry(entry) {
                store.append(entry);
                sync();
            },
            onStatus: setStatus
        });
        streamRef.current = stream;
        return () => stream.close();
    }, [baseUrl]);

    const commitBaseUrl = (event: React.FormEvent) => {
        event.preventDefault();
        // Empty input = same-origin (relative route; the dev proxy serves it).
        const next = draft.trim();
        setDraft(next);
        setBaseUrl(next);
        saveStoredBaseUrl(next);
    };

    return (
        <div className="monitor">
            <header className="monitor__header">
                <h1 className="monitor__title">Provider Monitor</h1>
                <span className={`status status--${status}`} title={baseUrl || 'same origin'}>
                    <span className="status__dot" />
                    {STATUS_LABEL[status]}
                </span>
            </header>
            <form className="monitor__base" onSubmit={commitBaseUrl}>
                <label className="monitor__label" htmlFor="provider-base-url">
                    Provider base URL
                </label>
                <input
                    className="monitor__input"
                    id="provider-base-url"
                    value={draft}
                    placeholder={DEFAULT_BASE_URL}
                    onChange={event => setDraft(event.target.value)}
                />
                <button className="monitor__connect" type="submit">
                    Connect
                </button>
            </form>
            <main className="monitor__list">
                {entries.length === 0 ? (
                    <p className="monitor__empty">No requests captured yet.</p>
                ) : (
                    entries.map(entry => <EntryRow key={entry.id} entry={entry} />)
                )}
            </main>
        </div>
    );
}