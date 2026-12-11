// @vitest-environment jsdom
/// <reference lib="dom" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { bodymap } from "../src/ui/bodymap.js";

// Without WebGL the viewer must say so plainly and keep the rest working.
const root = join(import.meta.dirname, "..");
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const requested: string[] = [];

beforeAll(async () => {
  const html = readFileSync(join(root, "dist", "viewer", "index.html"), "utf8");
  document.documentElement.innerHTML = html.replace(/^<!doctype html>/i, "");
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as never;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  globalThis.fetch = (async (url: string) => {
    requested.push(url);
    return { json: async () => ({ ...bodymap(), project: "demo" }) };
  }) as never;
  globalThis.EventSource = class {
    addEventListener() {}
  } as never;
  await import(pathToFileURL(join(root, "dist", "viewer", "app.js")).href);
  await new Promise((r) => setTimeout(r, 20));
});

describe("viewer without WebGL", () => {
  it("explains that the 3D body needs WebGL and offers the organs list", () => {
    expect($("loader").hidden).toBe(false);
    expect($("loader-text").textContent).toContain("needs WebGL");
    expect($("loader-organs").hidden).toBe(false);
    expect($("stage-tools").hidden).toBe(true);
    expect(($("layers") as HTMLFieldSetElement).disabled).toBe(true);
    expect(requested).not.toContain("/api/anatomy");
    $("loader-organs").click();
    expect($("view-organs").hidden).toBe(false);
    expect(document.querySelectorAll("#organ-rows tr")).toHaveLength(bodymap().organs.length);
  });
});
