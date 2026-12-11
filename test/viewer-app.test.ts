// @vitest-environment jsdom
/// <reference lib="dom" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bodymap } from "../src/ui/bodymap.js";

// The 3D view needs WebGL, which jsdom lacks: a stand-in records what the app asks of it.
const calls: { focus: string[][]; mark: [string[], string | undefined][]; layers: unknown[] } = {
  focus: [],
  mark: [],
  layers: [],
};
let pick: ((part: unknown) => void) | undefined;
vi.mock("../dist/viewer/body3d.js", () => ({
  createBody3D: async (opts: {
    onPick?: (p: unknown) => void;
    manifest: { parts: { id: string }[] };
  }) => {
    pick = opts.onPick;
    const looks: Record<string, { visible: boolean; opacity: number }> = {};
    return {
      parts: new Map(opts.manifest.parts.map((p) => [p.id, p])),
      layer: (l: string) =>
        looks[l] ?? { visible: true, opacity: 0.5, color: "#fff", base: 0, rim: 0 },
      setLayer: (l: string, look: object) => calls.layers.push([l, look]),
      setMode: () => {},
      focus: (ids: string[]) => calls.focus.push(ids),
      mark: (ids: string[], c: string | undefined) => calls.mark.push([ids, c]),
      reset: () => calls.focus.push([]),
      orbit: () => {},
      zoom: () => {},
      project: (p: number[]) => ({ x: 400 + (p[0] ?? 0) * 500, y: 600 - (p[1] ?? 0) * 300 }),
      render: () => {},
      setInset: () => {},
      fps: () => 60,
      benchmark: async () => 5,
      canvas: document.createElement("canvas"),
      dispose: () => {},
    };
  },
}));

const part = (id: string, name: string, layer: string, center: number[]) => ({
  id,
  name,
  layer,
  center,
  size: [0.05, 0.05, 0.05],
});
const manifest = {
  source: { attribution: "BodyParts3D", licence: "CC BY 4.0", licenceUrl: "", url: "" },
  parts: [
    part("FMA1", "left cerebral hemisphere part", "brain", [0.05, 1.6, 0]),
    part("FMA2", "left hippocampus", "brain", [0.03, 1.58, 0]),
    part("FMA3", "hypothalamus", "brain", [0, 1.57, 0]),
    part("FMA4", "left lunate", "skeleton", [0.3, 0.8, 0]),
    part("FMA5", "central canal of spinal cord", "nerves", [0, 1.5, -0.05]),
    part("FMA6", "fifth thoracic vertebra", "skeleton", [0, 1.25, -0.05]),
    part("FMA7", "right lunate", "skeleton", [-0.3, 0.8, 0]),
    part("FMA8", "right talus", "skeleton", [-0.1, 0.05, 0]),
    part("FMA9", "thyroid cartilage", "skeleton", [0, 1.45, 0.04]),
    part("FMA24474", "right femur", "skeleton", [-0.1, 0.7, 0]),
  ],
  groups: [
    { id: "FMA61819", name: "left cerebral hemisphere", parts: ["FMA1", "FMA2"] },
    { id: "FMA67292", name: "right cerebral hemisphere", parts: [] },
    { id: "FMA72713", name: "right hippocampus", parts: [] },
    { id: "FMA72714", name: "left hippocampus", parts: ["FMA2"] },
    { id: "FMA62001", name: "diencephalon", parts: ["FMA3"] },
    { id: "FMA9714", name: "left hand", parts: ["FMA4"] },
    { id: "FMA7647", name: "spinal cord", parts: ["FMA5"] },
    { id: "FMA13478", name: "vertebral column", parts: ["FMA6"] },
    { id: "FMA9713", name: "right hand", parts: ["FMA7"] },
    { id: "FMA11343", name: "right foot", parts: ["FMA8"] },
    { id: "FMA55108", name: "laryngeal cartilage", parts: ["FMA9"] },
  ],
};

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
  // jsdom has no WebGL; the stand-in above replaces the renderer, so let the probe pass.
  HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
  // jsdom lays nothing out: give the stage a size so labels have somewhere to go.
  for (const prop of ["clientWidth", "offsetWidth"])
    Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get: () => 1200 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => 800,
  });
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  } as never;
  const routes: Record<string, unknown> = {
    "/api/bodymap": map,
    "/api/anatomy": { state: "ready", source: "local" },
    "/anatomy/manifest.json": manifest,
  };
  globalThis.fetch = (async (url: string) => ({ json: async () => routes[url] })) as never;
  globalThis.EventSource = class {
    addEventListener(type: string, fn: (ev: { data?: string }) => void) {
      listeners.set(type, fn);
    }
  } as never;
  const app = pathToFileURL(join(root, "dist", "viewer", "app.js")).href;
  await import(app);
  for (let i = 0; i < 50 && !document.getElementById("loader")?.hidden; i++)
    await new Promise((r) => setTimeout(r, 10));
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

  it("loads the model, enables the layer controls and puts organ labels on the body", () => {
    expect($("loader").hidden).toBe(true);
    expect(($("layers") as HTMLFieldSetElement).disabled).toBe(false);
    expect(document.querySelectorAll("#layer-rows input[type=checkbox]")).toHaveLength(6);
    const labels = [...document.querySelectorAll<HTMLElement>("#organ-labels .organ")];
    expect(labels.map((l) => l.dataset.id).sort()).toEqual(map.organs.map((o) => o.id).sort());
    expect(labels.every((l) => l.style.transform.startsWith("translate("))).toBe(true);
    const box = $("layer-skin") as HTMLInputElement;
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    expect(calls.layers.at(-1)).toEqual(["skin", { visible: false }]);
  });

  it("marks health with words and shapes, not colour alone, and tints the organ's parts", () => {
    const organ = document.querySelector('.organ[data-id="reflex.linter"]');
    expect(organ?.getAttribute("aria-label")).toContain("warning, 1 recoverable error");
    expect(organ?.querySelector(".organ-glyph path")).not.toBeNull(); // half-filled ring
    // The vertebral column and the cord carry the reflexes; amber tint, never colour alone.
    expect(calls.mark).toContainEqual([["FMA5", "FMA6"], "#ffb547"]);
    // The hippocampus belongs to memory, not to the hemisphere around it.
    expect(calls.mark).toContainEqual([["FMA1"], undefined]);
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

  it("opens an organ file from its label, glides to it, and Esc returns focus", () => {
    const organ = document.querySelector<HTMLButtonElement>('.organ[data-id="thalamus.mcp"]');
    organ?.focus();
    organ?.click();
    expect($("drawer").hidden).toBe(false);
    expect($("drawer-title").textContent).toBe("Thalamus");
    expect(document.activeElement).toBe($("drawer-title"));
    expect($("drawer-body").textContent).toContain("mcp.call");
    expect($("drawer-body").textContent).toContain("Diencephalon");
    expect(calls.focus.at(-1)).toEqual(["FMA3"]);
    key("Escape");
    expect($("drawer").hidden).toBe(true);
    expect(document.activeElement).toBe(organ);
    expect(calls.focus.at(-1)).toEqual([]);
  });

  it("opens the organ a picked part belongs to, or a part file when it maps to none", () => {
    pick?.(manifest.parts[3]);
    expect($("drawer-title").textContent).toBe("Touch");
    expect($("drawer-body").textContent).toContain("You picked: left lunate (FMA4)");
    expect(calls.focus.at(-1)).toEqual(["FMA4"]);
    pick?.(manifest.parts[9]);
    expect($("drawer-title").textContent).toBe("right femur");
    expect($("drawer-sub").textContent).toBe("FMA24474 · Skeleton");
    expect($("drawer-body").textContent).toContain("Not mapped to a Nervo component");
    key("Escape");
    expect($("drawer").hidden).toBe(true);
  });

  it("finds any body part in search and jumps to it", () => {
    key("k", { ctrlKey: true });
    const input = $("search-input") as HTMLInputElement;
    input.value = "femur";
    input.dispatchEvent(new Event("input"));
    const first = document.querySelector('#search-results [role="option"]');
    expect(first?.textContent).toBe("right femurpart");
    key("Enter", {}, input);
    expect($("drawer-title").textContent).toBe("right femur");
    expect(calls.focus.at(-1)).toEqual(["FMA24474"]);
    key("Escape");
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
});
