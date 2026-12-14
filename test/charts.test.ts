// @vitest-environment jsdom
/// <reference lib="dom" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  bars,
  compact,
  donut,
  gauge,
  idleRuns,
  lineChart,
  monotonePath,
  niceTicks,
  sparkline,
  tableView,
} from "../viewer/src/charts.js";

const starts = Array.from({ length: 7 }, (_, i) =>
  new Date(Date.UTC(2026, 11, 6 + i)).toISOString(),
);
const fmt = (iso: string, long: boolean) => (long ? `day ${iso.slice(0, 10)}` : iso.slice(8, 10));

describe("chart maths", () => {
  it("picks round ticks that cover the data", () => {
    expect(niceTicks(0, 7, 4)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(0, 1234, 4)).toEqual([0, 500, 1000, 1500]);
    expect(niceTicks(0, 0)).toEqual([0, 1]);
    // Counts: whole steps only, so an all-zero chart reads 0 and 1, not 0, 0, 1, 1, 1.
    expect(niceTicks(0, 1, 4, true)).toEqual([0, 1]);
    expect(niceTicks(0, 3, 4, true)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(0, 7, 4, true)).toEqual([0, 2, 4, 6, 8]);
  });

  it("writes compact axis numbers: in full under 10,000", () => {
    expect([
      compact(950),
      compact(9999),
      compact(12_400),
      compact(250_000),
      compact(3_400_000),
    ]).toEqual(["950", "9,999", "12.4K", "250K", "3.4M"]);
  });

  it("draws a monotone curve that never dips below a flat zero run", () => {
    const d = monotonePath([
      [0, 100],
      [10, 100],
      [20, 0],
      [30, 100],
    ]);
    const ys = [...d.matchAll(/[ C,]?(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) =>
      Number(m[2]),
    );
    // y grows downwards: 100 is the baseline; no control point goes below it.
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
    expect(d.startsWith("M0,100C")).toBe(true);
  });

  it("finds idle runs of at least two empty buckets", () => {
    expect(idleRuns([0, 0, 3, 0, 1, 0, 0, 0])).toEqual([
      [0, 1],
      [5, 7],
    ]);
    expect(idleRuns([1, 0, 1])).toEqual([]);
  });
});

describe("line chart", () => {
  function mount(series = [{ id: "a", label: "Signals", values: [3, 0, 0, 5, 8, 2, 4] }]) {
    const chart = lineChart({ starts, series, formatX: fmt, label: "Signals per day" });
    document.body.append(chart.element);
    const svg = chart.element.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, width: 600, top: 0, height: 220 }) as DOMRect;
    return { chart, svg };
  }

  it("draws a 2 px line with a gradient area, a dotted grid and idle bands", () => {
    const { chart, svg } = mount();
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Signals per day");
    expect(svg.querySelectorAll(".chart-line")).toHaveLength(1);
    expect(svg.querySelector(".chart-area")?.getAttribute("fill")).toMatch(/^url\(#nc\d+-g0\)$/);
    expect(svg.querySelectorAll(".chart-grid").length).toBeGreaterThan(2);
    expect(svg.querySelectorAll(".chart-idle")).toHaveLength(1);
    // One series: the title says what it is, so no legend.
    expect((chart.element.querySelector(".chart-legend") as HTMLElement).hidden).toBe(true);
    chart.destroy();
  });

  it("shows a legend for two or more series", () => {
    const { chart } = mount([
      { id: "a", label: "This period", values: [1, 2, 3, 4, 5, 6, 7] },
      { id: "b", label: "Previous period", values: [2, 2, 2, 2, 2, 2, 2] },
    ]);
    const legend = chart.element.querySelector(".chart-legend") as HTMLElement;
    expect(legend.hidden).toBe(false);
    expect(legend.textContent).toBe("This periodPrevious period");
    chart.destroy();
  });

  it("snaps the crosshair to the nearest bucket and lists every series, value first", () => {
    const { chart, svg } = mount([
      { id: "a", label: "Signals", values: [3, 0, 0, 5, 8, 2, 4] },
      { id: "b", label: "Lint runs", values: [1, 0, 0, 1, 2, 0, 1] },
    ]);
    // Plot spans x 44..588 in a 600-wide box; 4 of 6 steps is x≈406.
    svg.dispatchEvent(new MouseEvent("pointermove", { clientX: 410 }) as PointerEvent);
    expect(chart.index).toBe(4);
    const tip = chart.element.querySelector(".chart-tip") as HTMLElement;
    expect(tip.hidden).toBe(false);
    expect(tip.querySelector(".chart-tip-when")?.textContent).toBe("day 2026-12-10");
    const rows = [...tip.querySelectorAll(".chart-tip-row")].map((r) => r.textContent);
    expect(rows).toEqual(["8Signals", "2Lint runs"]);
    svg.dispatchEvent(new MouseEvent("pointerleave"));
    expect(tip.hidden).toBe(true);
    chart.destroy();
  });

  it("moves the crosshair with the keyboard and announces the values", () => {
    const { chart, svg } = mount();
    svg.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(chart.index).toBe(0);
    svg.dispatchEvent(new KeyboardEvent("keydown", { key: "End" }));
    expect(chart.index).toBe(6);
    expect(chart.element.querySelector("[aria-live]")?.textContent).toBe(
      "day 2026-12-12: Signals 4",
    );
    svg.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(chart.index).toBe(-1);
    chart.destroy();
  });

  it("updates in place when the metric changes", () => {
    const { chart, svg } = mount();
    chart.update({
      series: [{ id: "c", label: "MCP calls", values: [0, 0, 0, 0, 0, 0, 0] }],
      label: "MCP calls per day",
    });
    expect(svg.getAttribute("aria-label")).toBe("MCP calls per day");
    expect(svg.querySelectorAll(".chart-idle")).toHaveLength(1);
    chart.destroy();
  });
});

describe("small charts", () => {
  it("sparkline ends on the latest value", () => {
    const s = sparkline([1, 2, 3, 2, 5], "Signals, last 5 days");
    expect(s.getAttribute("aria-label")).toBe("Signals, last 5 days");
    expect(s.querySelector(".spark-end")).not.toBeNull();
  });

  it("donut draws a segment per non-zero part, with a centre label and a legend", () => {
    const d = donut(
      [
        { label: "Floor", value: 3, className: "is-floor" },
        { label: "Reflex", value: 0, className: "is-reflex" },
        { label: "Polish", value: 1, className: "is-polish" },
      ],
      { value: "4", label: "findings" },
    );
    expect(d.querySelectorAll(".donut-seg")).toHaveLength(2);
    expect(d.querySelector(".donut-value")?.textContent).toBe("4");
    expect(d.querySelector("svg")?.getAttribute("aria-label")).toBe(
      "findings: 4. Floor 3, Reflex 0, Polish 1",
    );
    expect(d.querySelectorAll(".chart-key")).toHaveLength(3);
  });

  it("bars scale to the largest value and print the value at the tip", () => {
    const b = bars(
      [
        { label: "Linter", value: 50 },
        { label: "Chat", value: 10 },
      ],
      "Signals by organ",
    );
    const fills = [...b.querySelectorAll<HTMLElement>(".bar-fill")].map((f) => f.style.width);
    expect(fills).toEqual(["100%", "20%"]);
    expect([...b.querySelectorAll(".bar-value")].map((v) => v.textContent)).toEqual(["50", "10"]);
  });

  it("gauge is a meter with lit segments and a word", () => {
    const g = gauge(7, 10, "lint runs with a clean floor");
    expect(g.querySelector("[role=meter]")?.getAttribute("aria-valuenow")).toBe("7");
    expect(g.querySelectorAll(".gauge-seg.is-lit")).toHaveLength(7);
    expect(g.textContent).toContain("70% · lint runs with a clean floor");
  });

  it("table view carries the same numbers", () => {
    const t = tableView("Signals per day", ["Day", "Signals"], [["Mon", 1200]]);
    expect(t.caption?.textContent).toBe("Signals per day");
    expect(t.querySelector("tbody th")?.getAttribute("scope")).toBe("row");
    expect(t.querySelector("td.num")?.textContent).toBe("1,200");
  });
});

describe("chart CSS", () => {
  it("lets the hidden attribute win over display rules (jsdom can't see this)", () => {
    const css = readFileSync("viewer/style.css", "utf8");
    for (const cls of ["chart-legend", "ov-empty", "ov-custom", "view--overview"]) {
      const sets = new RegExp(
        `\\.${cls}\\s*\\{[^}]*display:\\s*(flex|grid|block|inline-flex)`,
      ).test(css);
      if (sets)
        expect(css, `.${cls}[hidden]`).toMatch(
          new RegExp(`\\.${cls}\\[hidden\\]\\s*\\{\\s*display:\\s*none`),
        );
    }
  });
});
