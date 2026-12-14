import { type ChildProcess, spawn } from "node:child_process";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { findChrome, measure, overBudget } from "../scripts/perf/trace.mjs";

/**
 * The viewer's CPU budgets in a real (headless) Chromium: no layout while idle or while
 * hovering the notch pill or the dock, none per move while dragging a panel, under 2 ms of
 * page script per frame. Slow under software rendering (minutes), so it runs only on
 * request: NERVO_PERF=1 npx vitest run test/perf-budget.test.ts
 */
const chrome = findChrome();
const on = process.env.NERVO_PERF === "1" && chrome !== undefined;
let server: ChildProcess | undefined;

afterAll(() => {
  server?.kill();
});

describe.skipIf(!on)("viewer performance budgets (headless Chromium)", () => {
  it("meets every budget", { timeout: 900_000 }, async () => {
    const port = 4800 + Math.floor(Math.random() * 100);
    const root = join(import.meta.dirname, "..");
    server = spawn(
      process.execPath,
      [join(root, "dist", "cli", "index.js"), "view", "--port", String(port)],
      {
        cwd: root,
        stdio: "ignore",
      },
    );
    await new Promise((r) => setTimeout(r, 2500));
    const report = await measure({ url: `http://127.0.0.1:${port}/` });
    expect(overBudget(report.results)).toEqual([]);
  });
});
