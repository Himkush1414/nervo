// @vitest-environment jsdom
/// <reference lib="dom" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { bodymap } from "../src/ui/bodymap.js";

// Drives the built viewer (dist/viewer, built by the global setup) in jsdom with
// a fake server: the real body map, and signals pushed through a fake EventSource.

const root = join(import.meta.dirname, "..");
const listeners = new Map<string, (ev: { data?: string }) => void>();
const map = { ...bodymap(), project: "demo-project" };
const now = Date.now();
const sig = (i: number, nerve: string, organ: string, payload: Record<string, unknown> = {}) => ({
  id: `0${i}`,
  ts: new Date(now - (20 - i) * 1000).toISOString(),
  nerve,
  source: organ,
  organ,
  traceId: `t${i}`,
  edges: [],
  summary: `${nerve} summary`,
  payload,
});

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const key = (k: string, opts: KeyboardEventInit = {}, target: EventTarget = document) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...opts }));

beforeAll(async () => {
  const html = readFileSync(join(root, "dist", "viewer", "index.html"), "utf8");
  document.documentElement.innerHTML = html.replace(/^<!doctype html>/i, "");
  // jsdom lacks these browser APIs.
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as never;
  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 100,
    getPointAtLength: () => ({ x: 0, y: 0 }),
  });
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  Element.prototype.scrollIntoView = () => {};
  globalThis.fetch = (async () => ({ json: async () => map })) as never;
  globalThis.EventSource = class {
    addEventListener(type: string, fn: (ev: { data?: string }) => void) {
      listeners.set(type, fn);
    }
  } as never;
  const app = pathToFileURL(join(root, "dist", "viewer", "app.js")).href;
  await import(app);
  await new Promise((r) => setTimeout(r, 0));
  listeners.get("open")?.({});
  listeners.get("signals")?.({
    data: JSON.stringify([
      sig(1, "cc.session.start", "sense.cc-hooks"),
      sig(2, "cc.file.written", "sense.cc-hooks", { path: "a.html" }),
      sig(3, "lint.request", "reflex.linter"),
      sig(4, "lint.finding", "reflex.linter", {
        severity: "floor",
        ruleId: "a11y-img-alt",
        file: "a.html",
        line: 3,
      }),
      sig(5, "lint.summary", "reflex.linter", {
        counts: { floor: 1, reflex: 0, polish: 0, waived: 0 },
      }),
      sig(6, "mcp.call", "thalamus.mcp", { tool: "rules_search", ok: true }),
    ]),
  });
  listeners.get("health")?.({
    data: JSON.stringify({
      "reflex.linter": { color: "amber", reason: "1 recoverable error in the last minute" },
    }),
  });
});

describe("viewer shell", () => {
  it("shows the project, live status and counts from real signals", () => {
    expect($("project").textContent).toBe("demo-project");
    expect($("status").textContent).toBe("Live · 6 signals");
    const counts = Object.fromEntries(
      [...document.querySelectorAll("#counts-rows tr")].map((tr) => [
        tr.children[0]?.textContent,
        tr.children[1]?.textContent,
      ]),
    );
    expect(counts).toMatchObject({
      Signals: "6",
      Sessions: "1",
      "Lint runs": "1",
      "Floor findings": "1",
      "MCP calls": "1",
    });
    expect($("strip-summary").textContent).toMatch(/^6 signals in the last 30 minutes/);
  });

  it("marks health with words and shapes, not colour alone", () => {
    const organ = document.querySelector('.organ[data-id="reflex.linter"]');
    expect(organ?.getAttribute("aria-label")).toContain("warning, 1 recoverable error");
    expect(organ?.querySelector(".organ-glyph path")).not.toBeNull(); // half-filled ring
    const row = [...document.querySelectorAll("#organ-rows tr")].find((r) =>
      r.textContent?.includes("Reflexes"),
    );
    expect(row?.textContent).toContain("◐ warning");
  });

  it("answers Lens questions from the data in view", () => {
    const ask = (q: string) => {
      [...document.querySelectorAll<HTMLButtonElement>("#questions .chip")]
        .find((b) => b.textContent === q)
        ?.click();
      return $("answer").textContent;
    };
    expect(ask("What needs attention?")).toBe(
      "Reflexes is warning (1 recoverable error in the last minute).",
    );
    expect(ask("Latest finding?")).toMatch(/^floor a11y-img-alt in a\.html:3, \d+ s ago\.$/);
    expect(ask("Is the floor clean?")).toMatch(/^No: the last lint run .* found 1 floor issue\.$/);
    expect(ask("Which organ is busiest?")).toMatch(/^Reflexes, .*: 3 of 6 signals/);
  });

  it("opens an organ file from the map by keyboard, glides to it, and Esc returns focus", async () => {
    const organ = document.querySelector<SVGGElement>('.organ[data-id="thalamus.mcp"]');
    organ?.focus();
    organ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect($("drawer").hidden).toBe(false);
    expect($("drawer-title").textContent).toBe("Thalamus");
    expect(document.activeElement).toBe($("drawer-title"));
    expect($("drawer-body").textContent).toContain("mcp.call");
    const viewBox = () => document.getElementById("map")?.getAttribute("viewBox");
    await new Promise((r) => setTimeout(r, 700));
    const [x, y, w, h] = (viewBox() ?? "").split(" ").map(Number);
    expect(w).toBeCloseTo(620);
    expect(h).toBeCloseTo(446.4);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    key("Escape");
    expect($("drawer").hidden).toBe(true);
    expect(document.activeElement).toBe(organ);
    await new Promise((r) => setTimeout(r, 700));
    expect(viewBox()).toBe("0.0 0.0 1000.0 720.0");
  });

  it("Ctrl+K search finds organs, nerves and actions, with arrow keys and Enter", () => {
    key("k", { ctrlKey: true });
    const dialog = $("search") as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    const input = $("search-input") as HTMLInputElement;
    input.value = "lint.";
    input.dispatchEvent(new Event("input"));
    const options = () =>
      [...document.querySelectorAll('#search-results [role="option"]')].map((o) => o.textContent);
    expect(options()).toEqual(
      expect.arrayContaining(["lint.findingnerve", "lint.requestnerve", "lint.summarynerve"]),
    );
    key("ArrowDown", {}, input);
    const selected = document.querySelector('#search-results [aria-selected="true"]');
    expect(input.getAttribute("aria-activedescendant")).toBe(selected?.id);
    key("Enter", {}, input);
    expect(dialog.open).toBe(false);
    expect($("view-signals").hidden).toBe(false);
    expect($("signals-filter-text").textContent).toMatch(/^Showing only lint\./);
    expect(document.querySelectorAll("#feed-list li")).toHaveLength(1);
  });

  it("switches views from the sidebar and the L key, and toggles the Lens", () => {
    document.querySelector<HTMLButtonElement>('.nav-item[data-view="map"]')?.click();
    expect($("view-map").hidden).toBe(false);
    key("l", {}, document.body);
    expect($("view-organs").hidden).toBe(false);
    expect(
      document.querySelector('.nav-item[data-view="organs"]')?.getAttribute("aria-current"),
    ).toBe("page");
    $("lens-toggle").click();
    expect($("lens").hidden).toBe(true);
    expect($("lens-toggle").getAttribute("aria-expanded")).toBe("false");
  });

  it("hides a nerve direction from the Lens", () => {
    const box = $("show-efferent") as HTMLInputElement;
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    const hidden = [...document.querySelectorAll(".edge--efferent")].every((e) =>
      e.classList.contains("is-hidden"),
    );
    expect(hidden).toBe(true);
  });
});
