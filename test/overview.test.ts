// @vitest-environment jsdom
/// <reference lib="dom" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOverview,
  delta,
  type Metrics,
  prSeries,
  rangeFor,
  sourceName,
} from "../viewer/src/overview.js";

const NOW = Date.parse("2026-12-12T15:00:00.000Z");
const DAY = 86_400_000;
const IDS = [
  "signals",
  "sessions",
  "lint_runs",
  "floor_findings",
  "reflex_findings",
  "polish_findings",
  "clean_runs",
  "mcp_calls",
  "chat_turns",
  "chat_tokens",
  "actions",
  "blocked",
] as const;

function metrics(
  from: number,
  to: number,
  scale = 1,
  since: string | null = "2026-11-01T00:00:00.000Z",
): Metrics {
  const n = Math.round((to - from) / DAY);
  const starts = Array.from({ length: n }, (_, i) => new Date(from + i * DAY).toISOString());
  const series = Object.fromEntries(
    IDS.map((id, k) => [id, starts.map((_, i) => ((i + k) % 3) * scale)]),
  ) as Metrics["series"];
  const totals = Object.fromEntries(
    IDS.map((id) => [id, series[id].reduce((a, b) => a + b, 0)]),
  ) as Metrics["totals"];
  // Every signal has a source, so the total is the sum of bySource.
  totals.signals = 10;
  totals.lint_runs = 4;
  totals.clean_runs = 3;
  const previous = Object.fromEntries(IDS.map((id) => [id, 2])) as Metrics["previous"];
  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    bucket: "day",
    starts,
    series,
    totals,
    previous,
    bySource: { "reflex.linter": 6, "immune.gateway": 3, "hub.chat": 1 },
    ...(since ? { since } : {}),
    definitions: Object.fromEntries(
      IDS.map((id) => [id, { label: `L ${id}`, definition: `D ${id}` }]),
    ) as Metrics["definitions"],
  };
}

const ORGANS = [
  {
    id: "reflex.linter",
    name: "Spinal reflex",
    what: "Linter",
    health: { word: "Healthy", glyph: "●", color: "green" },
  },
  {
    id: "immune.gateway",
    name: "Immune gate",
    what: "Gateway",
    health: { word: "Warning", glyph: "▲", color: "amber" },
  },
  {
    id: "limb.note",
    name: "Right forearm",
    what: "Note writer",
    health: { word: "No data", glyph: "○", color: "gray" },
  },
];

describe("overview helpers", () => {
  it("covers presets, earlier periods and custom ranges", () => {
    const week = rangeFor("7d", 0, NOW);
    expect([week.to - week.from, week.to, week.bucket]).toEqual([7 * DAY, NOW, "day"]);
    expect(rangeFor("7d", 1, NOW).to).toBe(NOW - 7 * DAY);
    expect(rangeFor("today", 0, NOW).bucket).toBe("hour");
    expect(rangeFor("30d", 0, NOW).to - rangeFor("30d", 0, NOW).from).toBe(30 * DAY);
    const custom = { from: NOW - 3 * DAY, to: NOW };
    expect(rangeFor("custom", 1, NOW, custom)).toEqual({
      from: NOW - 6 * DAY,
      to: NOW - 3 * DAY,
      bucket: "day",
    });
  });

  it("words the change against the previous period, with a tone only where up or down means something", () => {
    expect(delta(12, 10, "signals")).toEqual({
      text: "↑ 20% up on the previous period",
      tone: "neutral",
    });
    expect(delta(3, 6, "floor_findings")).toEqual({
      text: "↓ 50% down on the previous period",
      tone: "good",
    });
    expect(delta(4, 0, "floor_findings").tone).toBe("bad");
    expect(delta(0, 0, "signals").text).toBe("None in either period");
    expect(delta(5, 5, "signals").text).toBe("Same as the previous period");
  });

  it("names hub sources in words and organs by what they do", () => {
    const organs = new Map([["reflex.linter", "Linter"]]);
    expect(
      ["reflex.linter", "hub.gateway", "brain.echo", "brain.qwen", "x.y"].map((id) =>
        sourceName(id, organs),
      ),
    ).toEqual(["Linter", "Gateway", "Echo brain (simulated)", "Brain: qwen", "x.y"]);
  });

  it("counts merged PRs per bucket and ignores plain commits", () => {
    const starts = ["2026-12-10T00:00:00.000Z", "2026-12-11T00:00:00.000Z"];
    const commits = [
      { sha: "a", ts: "2026-12-10T10:00:00Z", subject: "Merge", pr: 1 },
      { sha: "b", ts: "2026-12-11T10:00:00Z", subject: "Merge", pr: 2 },
      { sha: "c", ts: "2026-12-11T11:00:00Z", subject: "chore: x" },
      { sha: "d", ts: "2026-12-13T10:00:00Z", subject: "Merge", pr: 3 },
    ];
    expect(prSeries(commits, starts, "2026-12-12T00:00:00.000Z")).toEqual([1, 1]);
  });
});

describe("overview page", () => {
  let host: HTMLElement;
  let calls: string[];
  let fail: boolean;
  let since: string | null;
  const opened: string[] = [];

  beforeEach(() => {
    host = document.createElement("section");
    document.body.replaceChildren(host);
    calls = [];
    fail = false;
    since = "2026-11-01T00:00:00.000Z";
    opened.length = 0;
  });
  afterEach(() => vi.restoreAllMocks());

  function make() {
    const fetchJson = async <T>(url: string): Promise<T> => {
      calls.push(url);
      if (fail) throw new Error("hub is offline");
      if (url === "/api/history")
        return {
          available: true,
          commits: [
            {
              sha: "a",
              ts: new Date(NOW - DAY).toISOString(),
              subject: "Merge",
              pr: 64,
              branch: "feat/charts-module",
            },
            {
              sha: "b",
              ts: new Date(NOW - 9 * DAY).toISOString(),
              subject: "Merge",
              pr: 50,
              branch: "feat/old",
            },
          ],
        } as T;
      const u = new URL(url, "http://x");
      const from = Date.parse(u.searchParams.get("from") ?? "");
      const to = Date.parse(u.searchParams.get("to") ?? "");
      return metrics(from, to, to === NOW ? 2 : 1, since) as T;
    };
    return createOverview({
      host,
      fetchJson,
      organs: () => ORGANS,
      openOrgan: (id) => opened.push(id),
      now: () => NOW,
    });
  }

  it("shows skeletons in the final layout before the numbers arrive", () => {
    make();
    expect(host.querySelectorAll(".ov-kpi.skeleton")).toHaveLength(6);
    expect(host.querySelector(".ov-chart-skeleton")).not.toBeNull();
  });

  it("loads this period, the previous one and git history, and fills every part", async () => {
    const ov = make();
    await ov.refresh();
    expect(calls).toHaveLength(3);
    expect(calls[0]).toContain(`to=${new Date(NOW).toISOString()}`);
    expect(calls[1]).toContain(`to=${new Date(NOW - 7 * DAY).toISOString()}`);
    const cards = [...host.querySelectorAll<HTMLButtonElement>(".ov-kpi")];
    expect(cards.map((c) => c.querySelector(".ov-kpi-label")?.textContent)).toEqual([
      "L signals",
      "L lint_runs",
      "L floor_findings",
      "L mcp_calls",
      "L chat_turns",
      "Merged PRs",
    ]);
    expect(cards[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(cards[0]?.querySelector(".ov-kpi-def")?.textContent).toBe("D signals");
    expect(cards[5]?.querySelector(".ov-kpi-value")?.textContent).toBe("1");
    // This period and the previous one: two series, so a legend.
    expect(host.querySelectorAll(".ov-chart .chart-line")).toHaveLength(2);
    expect((host.querySelector(".chart-legend") as HTMLElement).hidden).toBe(false);
    expect(host.querySelector(".ov-empty")?.hasAttribute("hidden")).toBe(true);
    expect(host.querySelector(".ov-prs")?.textContent).toContain("#64");
    expect(host.querySelector(".ov-prs")?.textContent).not.toContain("#50");
    expect(host.querySelector("[role=meter]")?.getAttribute("aria-valuenow")).toBe("3");
    expect(
      host.querySelector<HTMLButtonElement>(".ov-range button[aria-label='Next period']")?.disabled,
    ).toBe(true);
  });

  it("swaps the main chart when a KPI card is picked", async () => {
    const ov = make();
    await ov.refresh();
    host.querySelectorAll<HTMLButtonElement>(".ov-kpi")[3]?.click();
    expect(ov.metric).toBe("mcp_calls");
    expect(host.querySelector("#ov-main-title")?.textContent).toBe("L mcp_calls per day");
    expect(host.querySelectorAll(".ov-kpi[aria-pressed=true]")).toHaveLength(1);
    expect(host.querySelector(".ov-details caption")?.textContent).toBe("L mcp_calls per day");
  });

  it("drops the previous period when compare is off, and steps back a period", async () => {
    const ov = make();
    await ov.refresh();
    const compare = host.querySelector<HTMLInputElement>(".ov-compare input") as HTMLInputElement;
    compare.checked = false;
    compare.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(host.querySelectorAll(".ov-chart .chart-line")).toHaveLength(1));
    expect(calls).toHaveLength(4);
    host
      .querySelector<HTMLButtonElement>(".ov-range button[aria-label='Previous period']")
      ?.click();
    await vi.waitFor(() => expect(calls).toHaveLength(5));
    expect(calls[4]).toContain(`to=${new Date(NOW - 7 * DAY).toISOString()}`);
    await vi.waitFor(() =>
      expect(
        host.querySelector<HTMLButtonElement>(".ov-range button[aria-label='Next period']")
          ?.disabled,
      ).toBe(false),
    );
  });

  it("lists organs by signals with in-cell bars, a totals row, filters, sorting and hidden columns", async () => {
    const ov = make();
    await ov.refresh();
    const names = () =>
      [...host.querySelectorAll(".ov-table tbody .link-btn")].map((b) => b.textContent);
    expect(names()).toEqual(["Spinal reflex", "Immune gate", "Right forearm"]);
    expect(host.querySelector<HTMLElement>(".ov-table .cell-bar-fill")?.style.width).toBe("100%");
    const total = host.querySelector(".ov-table tfoot")?.textContent ?? "";
    expect(total).toContain("Total (3 of 3 organs)");
    expect(total).toContain("9");
    expect(host.querySelector(".ov-organs > .ov-card-sub")?.textContent).toContain(
      "1 more signals came from the hub itself",
    );

    host.querySelector<HTMLButtonElement>("#ov-add-filter")?.click();
    const option = [...host.querySelectorAll<HTMLButtonElement>(".ov-menu .menu-item")].find((b) =>
      b.textContent?.startsWith("Needs attention"),
    );
    option?.click();
    expect(names()).toEqual(["Immune gate"]);
    host.querySelector<HTMLButtonElement>(".chip--on")?.click();
    expect(names()).toHaveLength(3);

    const sortByName = [...host.querySelectorAll<HTMLButtonElement>(".ov-table thead .sort")].find(
      (b) => b.textContent === "Organ",
    );
    sortByName?.click();
    expect(names()).toEqual(["Immune gate", "Right forearm", "Spinal reflex"]);
    expect(host.querySelector(".ov-table thead th[aria-sort]")?.getAttribute("aria-sort")).toBe(
      "ascending",
    );

    host.querySelector<HTMLButtonElement>("#ov-columns")?.click();
    const what = [...host.querySelectorAll<HTMLLabelElement>(".ov-menu label")].find((l) =>
      l.textContent?.includes("What it is"),
    );
    const box = what?.querySelector("input") as HTMLInputElement;
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    expect([...host.querySelectorAll(".ov-table thead .sort")].map((b) => b.textContent)).toEqual([
      "Organ",
      "Health",
      "Signals",
      "Share",
    ]);

    host.querySelector<HTMLButtonElement>(".ov-table tbody .link-btn")?.click();
    expect(opened).toEqual(["immune.gateway"]);
  });

  it("downloads the table as CSV with quoted cells", async () => {
    const ov = make();
    await ov.refresh();
    let blob: Blob | undefined;
    URL.createObjectURL = ((b: Blob) => {
      blob = b;
      return "blob:x";
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    host.querySelector<HTMLButtonElement>("#ov-download")?.click();
    expect(click).toHaveBeenCalledOnce();
    const text = await (blob as Blob).text();
    expect(text.split("\n")[0]).toBe('"Organ","What it is","Health","Signals","Share"');
    expect(text).toContain('"Spinal reflex","Linter","Healthy","6","60%"');
  });

  it("says when the log starts inside the period instead of calling everything new", async () => {
    since = new Date(NOW - 2 * DAY).toISOString();
    const ov = make();
    await ov.refresh();
    const deltas = [...host.querySelectorAll(".ov-kpi-delta")].map((d) => d.textContent);
    expect(deltas[0]).toMatch(/^No data recorded before /);
    // Git history is older than the event log, so merged PRs still compare.
    expect(deltas[5]).not.toMatch(/^No data recorded/);
    // No flat "previous period" line claiming zero activity.
    expect(host.querySelectorAll(".ov-chart .chart-line")).toHaveLength(1);
    expect(host.querySelector(".ov-main .ov-card-sub")?.textContent).toMatch(
      /no data recorded before .*, so no comparison$/,
    );
  });

  it("explains an empty project and a hub that can't be reached", async () => {
    since = null;
    const ov = make();
    await ov.refresh();
    expect(host.querySelector(".ov-empty")?.hasAttribute("hidden")).toBe(false);
    fail = true;
    await ov.refresh();
    expect(host.querySelector(".ov-range-text")?.textContent).toBe(
      "Couldn't load the numbers: hub is offline",
    );
    expect(host.classList.contains("is-loading")).toBe(false);
  });
});
