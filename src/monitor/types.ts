// Wire contract shared by the store, the SSE client and the UI.
//
// The TYPECRATE PROVIDER serves the monitor as Server-Sent Events at
// `GET {base}/providers/private/v1/monitor` (text/event-stream). On connect it
// emits ONE `event: snapshot` whose `data` is `{"entries":[…]}` (newest last),
// then one `event: entry` per new capture. Entry shape (fixed contract with
// packages/typecrate/provider):
//
//   {"id":u64,"at":"<ISO-8601>","endpoint":"chat/completions"|"responses",
//    "model":string,"status":u16,"durationMs":u64,
//    "request":<JSON value>,"response":<JSON value or string>,"truncated":bool}
//
// u64 id/durationMs and u16 status widen to JS `number` — fine for a monitor
// display (values here are request counters and millisecond durations).

// The one route the UI dials. Exported so tests, the barrel and any embedder
// can pin the exact path without string duplication.
export const MONITOR_ROUTE = '/providers/private/v1/monitor';

// Display cap: the UI keeps at most this many entries in memory (newest kept).
export const MONITOR_DISPLAY_LIMIT = 100;

// The endpoint values the provider emits today. Typed as a union for the badge
// rendering; parse-time validation accepts any string (a future endpoint must
// not silently break the stream).
export type MonitorEndpoint = 'chat/completions' | 'responses';

// One captured request/response pair, exactly as the SSE wire delivers it.
export type MonitorEntry = {
    id: number;
    at: string;
    endpoint: string;
    model: string;
    status: number;
    durationMs: number;
    request: unknown;
    response: unknown;
    truncated: boolean;
};