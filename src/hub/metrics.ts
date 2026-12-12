import { existsSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { DEFAULT_KEEP, eventLogPath, parseLines } from "../core/eventlog.js";
import type { Signal } from "../core/signal.js";
import type { ApiRoute } from "../ui/server.js";

/**
 * Real-data metrics for the Overview page: counts of signals per time bucket,
 * read from the project's event log (the active file and its rotated copies).
 * Every number here comes from a signal that was really written; nothing is
 * estimated or filled in.
 */

type Payload = Record<string, unknown> | undefined;

export interface MetricDef {
  label: string;
  /** What the number means, shown under the KPI label's dotted underline. */
  definition: string;
  /** How much one signal adds (0 when it doesn't count). */
  value(nerve: string, payload: Payload): number;
}

const one = (nerves: string[]) => (nerve: string) => (nerves.includes(nerve) ? 1 : 0);

export const METRICS = {
  signals: {
    label: "Signals",
    definition: "Every event an organ wrote to this project's event log.",
    value: () => 1,
  },
  sessions: {
    label: "Sessions",
    definition: "Claude Code sessions started in this project (cc.session.start).",
    value: one(["cc.session.start"]),
  },
  lint_runs: {
    label: "Lint runs",
    definition:
      "Finished nervo lint runs, from the CLI, the hooks or the MCP server (lint.summary).",
    value: one(["lint.summary"]),
  },
  floor_findings: {
    label: "Floor findings",
    definition:
      "Accessibility, security and honesty problems found by the linter. Floor rules can never be waived.",
    value: (nerve, p) => (nerve === "lint.finding" && p?.severity === "floor" ? 1 : 0),
  },
  reflex_findings: {
    label: "Reflex findings",
    definition:
      "Generic or careless defaults the linter found. They can be waived with a written reason.",
    value: (nerve, p) => (nerve === "lint.finding" && p?.severity === "reflex" ? 1 : 0),
  },
  polish_findings: {
    label: "Polish findings",
    definition: "Small refinements the linter suggests.",
    value: (nerve, p) => (nerve === "lint.finding" && p?.severity === "polish" ? 1 : 0),
  },
  clean_runs: {
    label: "Clean lint runs",
    definition:
      "Lint runs that ended with no floor findings (lint.summary with counts.floor at 0).",
    value: (nerve, p) => {
      const counts = p?.counts as { floor?: unknown } | undefined;
      return nerve === "lint.summary" && counts?.floor === 0 ? 1 : 0;
    },
  },
  mcp_calls: {
    label: "MCP calls",
    definition: "Tool calls Claude Code made to Nervo's MCP server (mcp.call).",
    value: one(["mcp.call"]),
  },
  chat_turns: {
    label: "Chat turns",
    definition: "Messages sent to a chat brain from the Nervo chat (chat.request).",
    value: one(["chat.request"]),
  },
  chat_tokens: {
    label: "Chat tokens",
    definition: "Tokens the chat brains streamed back, as each brain reported them (chat.done).",
    value: (nerve, p) =>
      nerve === "chat.done" && typeof p?.tokens === "number" ? Math.max(0, p.tokens) : 0,
  },
  actions: {
    label: "Actions done",
    definition: "Limb actions carried out after you confirmed their card (tool.executed).",
    value: one(["tool.executed"]),
  },
  blocked: {
    label: "Blocked requests",
    definition:
      "Requests the hub's gateway refused: wrong origin, no token, too large or too fast (immune.block).",
    value: one(["immune.block"]),
  },
} satisfies Record<string, MetricDef>;

export type MetricId = keyof typeof METRICS;
export const METRIC_IDS = Object.keys(METRICS) as MetricId[];

export const BUCKETS = { minute: 60_000, hour: 3_600_000, day: 86_400_000 } as const;
export type Bucket = keyof typeof BUCKETS;
const MAX_BUCKETS = 400;

export interface MetricsQuery {
  from: number;
  to: number;
  bucket: Bucket;
  /** The viewer's offset from UTC in minutes (Date#getTimezoneOffset), so days start at local midnight. */
  tzOffset?: number;
}

export interface MetricsResult {
  from: string;
  to: string;
  bucket: Bucket;
  /** Start of each bucket (ISO). */
  starts: string[];
  series: Record<MetricId, number[]>;
  totals: Record<MetricId, number>;
  /** Totals for the period of the same length just before `from`. */
  previous: Record<MetricId, number>;
  /** Signals in the period per source organ (the signal's `source`). */
  bySource: Record<string, number>;
  /** The oldest signal in the log, so the page can say how far back data goes. */
  since?: string;
  definitions: Record<MetricId, { label: string; definition: string }>;
}

/** Aligns `t` down to a bucket start, in the viewer's local time for days. */
function floorTo(t: number, bucket: Bucket, tzOffset: number): number {
  const size = BUCKETS[bucket];
  const shift = bucket === "day" ? -tzOffset * 60_000 : 0;
  return Math.floor((t + shift) / size) * size - shift;
}

const zeros = (n: number) =>
  Object.fromEntries(METRIC_IDS.map((id) => [id, new Array<number>(n).fill(0)])) as Record<
    MetricId,
    number[]
  >;
const zeroTotals = () =>
  Object.fromEntries(METRIC_IDS.map((id) => [id, 0])) as Record<MetricId, number>;

export function computeMetrics(
  signals: (Pick<Signal, "ts" | "nerve" | "payload"> & { source?: string })[],
  q: MetricsQuery,
): MetricsResult {
  const tz = q.tzOffset ?? 0;
  const size = BUCKETS[q.bucket];
  const start = floorTo(q.from, q.bucket, tz);
  const count = Math.max(1, Math.ceil((q.to - start) / size));
  if (count > MAX_BUCKETS) throw new RangeError(`at most ${MAX_BUCKETS} buckets`);
  const end = start + count * size;
  const span = end - start;
  const series = zeros(count);
  const totals = zeroTotals();
  const previous = zeroTotals();
  let since: number | undefined;
  const bySource: Record<string, number> = {};
  for (const s of signals) {
    const t = Date.parse(s.ts);
    if (Number.isNaN(t)) continue;
    if (since === undefined || t < since) since = t;
    const inNow = t >= start && t < end;
    const inPrev = t >= start - span && t < start;
    if (!inNow && !inPrev) continue;
    if (inNow && s.source) bySource[s.source] = (bySource[s.source] ?? 0) + 1;
    const payload = s.payload as Payload;
    for (const id of METRIC_IDS) {
      const v = (METRICS[id] as MetricDef).value(s.nerve, payload);
      if (!v) continue;
      if (inNow) {
        totals[id] += v;
        const i = Math.floor((t - start) / size);
        (series[id] as number[])[i] = ((series[id] as number[])[i] ?? 0) + v;
      } else previous[id] += v;
    }
  }
  return {
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString(),
    bucket: q.bucket,
    starts: Array.from({ length: count }, (_, i) => new Date(start + i * size).toISOString()),
    series,
    totals,
    previous,
    bySource,
    ...(since !== undefined ? { since: new Date(since).toISOString() } : {}),
    definitions: Object.fromEntries(
      METRIC_IDS.map((id) => [
        id,
        { label: METRICS[id].label, definition: METRICS[id].definition },
      ]),
    ) as MetricsResult["definitions"],
  };
}

/** The active log and its rotated copies (events.1.jsonl is the newest rotated one). */
function logFiles(root: string): string[] {
  const active = eventLogPath(root);
  const rotated = Array.from({ length: DEFAULT_KEEP }, (_, i) =>
    active.replace(/\.jsonl$/, `.${DEFAULT_KEEP - i}.jsonl`),
  );
  return [...rotated, active].filter((f) => existsSync(f));
}

/** Reads every signal of a project once, and again only when a log file changes. */
export class SignalArchive {
  #key = "";
  #signals: Signal[] = [];
  constructor(private readonly root: string) {}

  signals(): Signal[] {
    const files = logFiles(this.root);
    const key = files
      .map((f) => {
        const st = statSync(f);
        return `${f}:${st.size}:${st.mtimeMs}:${st.ino}`;
      })
      .join("|");
    if (key !== this.#key) {
      this.#signals = files.flatMap((f) => parseLines(readFileSync(f, "utf8")).signals);
      this.#key = key;
    }
    return this.#signals;
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** Parses `?from&to&bucket&tz`; returns an error message instead of throwing. */
export function parseMetricsQuery(url: URL, now = Date.now()): MetricsQuery | string {
  const bucket = (url.searchParams.get("bucket") ?? "day") as Bucket;
  if (!(bucket in BUCKETS)) return "bucket must be minute, hour or day";
  const to = url.searchParams.has("to") ? Date.parse(url.searchParams.get("to") ?? "") : now;
  const from = url.searchParams.has("from")
    ? Date.parse(url.searchParams.get("from") ?? "")
    : to - 7 * BUCKETS.day;
  if (Number.isNaN(from) || Number.isNaN(to)) return "from and to must be dates";
  if (from >= to) return "from must be before to";
  const tz = Number(url.searchParams.get("tz") ?? 0);
  if (!Number.isInteger(tz) || Math.abs(tz) > 840) return "tz must be minutes from UTC";
  if (Math.ceil((to - from) / BUCKETS[bucket]) > MAX_BUCKETS)
    return `too many ${bucket}s: pick a larger bucket or a shorter range`;
  return { from, to, bucket, tzOffset: tz };
}

/** GET /api/metrics?from=ISO&to=ISO&bucket=minute|hour|day&tz=-330 */
export function metricsRoutes(root: string, now: () => number = Date.now): ApiRoute[] {
  const archive = new SignalArchive(root);
  return [
    {
      method: "GET",
      path: "/api/metrics",
      perMinute: 60,
      handle: ({ res, url }) => {
        const q = parseMetricsQuery(url, now());
        if (typeof q === "string") return json(res, 400, { error: q });
        json(res, 200, computeMetrics(archive.signals(), q));
      },
    },
  ];
}
