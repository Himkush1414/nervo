// Measures the viewer's CPU-side cost per interaction with Chrome tracing over the
// DevTools protocol: layouts, style recalculations, paints, script time and long tasks
// on the page's main thread, while the pointer hovers the notch pill, sweeps the dock and
// drags a panel. GPU time is not visible here (a headless browser renders in software);
// the performance HUD (Shift+P) measures that on a real machine.
//
//   node scripts/perf/trace.mjs --url http://127.0.0.1:4747/ [--size 1366x768] [--json out.json]
//
// Needs a Chromium: --chrome <path>, NERVO_CHROME, or Playwright's chrome-headless-shell
// in ~/.cache/ms-playwright. Read-only: it only moves a pointer over the page.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(" ")
    .split(/\s*--/)
    .filter(Boolean)
    .map((a) => {
      const [k, ...v] = a.split(/\s+/);
      return [k, v.join(" ") || "true"];
    }),
);

export function findChrome(given = args.chrome ?? process.env.NERVO_CHROME) {
  if (given) return existsSync(given) ? given : undefined;
  const base = join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(base)) return undefined;
  for (const dir of readdirSync(base)
    .filter((d) => d.startsWith("chromium_headless_shell"))
    .sort()
    .reverse()) {
    const p = join(base, dir, "chrome-headless-shell-linux64", "chrome-headless-shell");
    if (existsSync(p)) return p;
  }
  return undefined;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * CPU-side budgets per scenario (round 7 B). Hovering the pill or the dock, doing nothing,
 * or moving a panel causes no layout at all; page script stays under 2 ms per frame (3 ms
 * while dragging the animated Brain panel). GPU time is not measured here.
 */
export const BUDGETS = {
  idle: { layouts: 0, scriptMsPerFrame: 2 },
  "pill-hover": { layouts: 0, scriptMsPerFrame: 2 },
  "dock-hover": { layouts: 0, scriptMsPerFrame: 2 },
  // Dragging the Brain panel also runs its animated graph: 3 ms of script, and a label may
  // change sides as the graph turns (a layout of its own, not the drag's).
  "panel-drag": { layouts: 2, scriptMsPerFrame: 3 },
};

/** Lines naming every budget a report breaks (empty when all pass). */
export function overBudget(results) {
  const out = [];
  for (const [name, limits] of Object.entries(BUDGETS)) {
    const r = results[name];
    if (!r) {
      out.push(`${name}: not measured`);
      continue;
    }
    for (const [key, max] of Object.entries(limits))
      if (r[key] > max) out.push(`${name}: ${key} ${r[key]} > ${max}`);
  }
  return out;
}

/** Main-thread work in a trace, by kind. Nested script events count once. */
export function summarise(events, ms) {
  const main = events.find((e) => e.name === "thread_name" && e.args?.name === "CrRendererMain");
  const own = events.filter(
    (e) => e.ph === "X" && (!main || (e.pid === main.pid && e.tid === main.tid)),
  );
  const pick = (names) => own.filter((e) => names.includes(e.name));
  const total = (list) => list.reduce((a, e) => a + (e.dur ?? 0), 0) / 1000;
  const SCRIPT = [
    "FunctionCall",
    "EvaluateScript",
    "EventDispatch",
    "FireAnimationFrame",
    "TimerFire",
    "v8.callFunction",
  ];
  let scriptMs = 0;
  let until = -1;
  for (const e of pick(SCRIPT).sort((a, b) => a.ts - b.ts)) {
    if (e.ts >= until) {
      scriptMs += (e.dur ?? 0) / 1000;
      until = e.ts + (e.dur ?? 0);
    }
  }
  const layouts = pick(["Layout"]);
  const styles = pick(["UpdateLayoutTree", "RecalculateStyles"]);
  const paints = pick(["Paint"]);
  const frames = pick(["FireAnimationFrame"]).length;
  const long = pick(["RunTask"]).filter((e) => (e.dur ?? 0) > 50_000);
  const round = (n) => Math.round(n * 100) / 100;
  return {
    seconds: round(ms / 1000),
    frames,
    layouts: layouts.length,
    layoutMs: round(total(layouts)),
    styleRecalcs: styles.length,
    styleMs: round(total(styles)),
    paints: paints.length,
    paintMs: round(total(paints)),
    scriptMs: round(scriptMs),
    scriptMsPerFrame: frames ? round(scriptMs / frames) : 0,
    longTasks: long.length,
    longestTaskMs: round(Math.max(0, ...long.map((e) => e.dur / 1000))),
  };
}

export async function measure({
  url,
  size = "1366x768",
  chrome = findChrome(),
  log = () => {},
  raw,
  why = false,
}) {
  if (!chrome) throw new Error("no Chromium found: pass --chrome or set NERVO_CHROME");
  const [W, H] = size.split("x").map(Number);
  const port = 9900 + Math.floor(Math.random() * 90);
  const profile = mkdtempSync(join(tmpdir(), "nervo-trace-"));
  const proc = spawn(
    chrome,
    [
      "--no-sandbox",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      `--window-size=${W},${H}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let ws;
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        target = list.find((t) => t.type === "page");
      } catch {}
    }
    if (!target) throw new Error("Chromium did not start");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r));
    let id = 0;
    const pending = new Map();
    let collected = [];
    let done;
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
      if (m.method === "Tracing.dataCollected") collected.push(...m.params.value);
      if (m.method === "Tracing.tracingComplete") done?.();
    });
    const send = (method, params = {}) =>
      new Promise((r) => {
        const i = ++id;
        pending.set(i, r);
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    const evaluate = async (expression) =>
      (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))
        .result?.result?.value;
    const move = (x, y, buttons = 0) =>
      send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x,
        y,
        buttons,
        button: buttons ? "left" : "none",
      });
    await send("Emulation.setDeviceMetricsOverride", {
      width: W,
      height: H,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Page.enable");
    await send("Page.navigate", { url });
    const t0 = Date.now();
    while (!(await evaluate(`document.getElementById("loader")?.hidden === true`))) {
      if (Date.now() - t0 > 300_000) throw new Error("the viewer did not finish loading");
      await sleep(300);
    }
    await evaluate("localStorage.clear()");
    // Let start-up work land first (web fonts, the first data), so it is not measured.
    await sleep(5000);
    const rect = (sel) =>
      evaluate(
        `(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && [r.left, r.top, r.width, r.height]; })()`,
      );

    async function trace(name, run) {
      collected = [];
      await send("Tracing.start", {
        categories:
          "devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing,v8.execute,toplevel" +
          (why
            ? ",disabled-by-default-devtools.timeline.invalidationTracking,disabled-by-default-devtools.timeline.stack"
            : ""),
        transferMode: "ReportEvents",
      });
      const start = Date.now();
      await run();
      const ms = Date.now() - start;
      const finished = new Promise((r) => {
        done = r;
      });
      await send("Tracing.end");
      await finished;
      if (raw) writeFileSync(join(raw, `${name}.json`), JSON.stringify(collected));
      const s = summarise(collected, ms);
      log(name, s);
      return [name, s];
    }

    // A pointer moving at about 60 events a second, like a real hand.
    async function path(points, ms, buttons = 0) {
      const steps = Math.max(2, Math.round(ms / 16));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const seg = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
        const local = t * (points.length - 1) - seg;
        const [x1, y1] = points[seg];
        const [x2, y2] = points[seg + 1];
        await move(x1 + (x2 - x1) * local, y1 + (y2 - y1) * local, buttons);
        await sleep(16);
      }
    }

    const results = [];
    const away = [Math.round(W * 0.8), Math.round(H * 0.5)];
    await move(...away);
    results.push(await trace("idle", () => sleep(3000)));

    // Each scenario comes in from a screen edge and leaves the same way, so the pointer
    // never crosses the figure (whose hover tip would be measured instead).
    const pill = await rect(".notch-pill");
    if (pill) {
      const c = [pill[0] + pill[2] / 2, pill[1] + pill[3] / 2];
      const edge = [W - 40, 3];
      await move(...edge);
      results.push(
        await trace("pill-hover", async () => {
          await path([edge, [c[0] + 200, 3], c], 400);
          await sleep(1200);
          await path([c, [c[0] + 60, c[1] + 4], c], 600);
          await path([c, [c[0] + 200, 3], edge], 300);
          await sleep(900);
        }),
      );
    }

    const dock = await rect("#dock");
    if (dock) {
      const x = dock[0] + dock[2] / 2;
      const edge = [2, dock[1] + 20];
      await move(...edge);
      results.push(
        await trace("dock-hover", async () => {
          await path([edge, [x, dock[1] + 20]], 300);
          await path(
            [
              [x, dock[1] + 20],
              [x, dock[1] + dock[3] - 20],
              [x, dock[1] + 20],
            ],
            2000,
          );
          await path([[x, dock[1] + 20], edge], 300);
          await sleep(500);
        }),
      );
    }

    await evaluate(`document.getElementById("brain-open")?.click()`);
    await sleep(2000);
    const head = await rect("#core-head");
    if (head) {
      const from = [head[0] + 40, head[1] + head[3] / 2];
      // Press and release stay outside the trace: a drag may lay out when it starts and
      // ends, never per move, and the moves are what is measured.
      await move(...from);
      await send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: from[0],
        y: from[1],
        button: "left",
        buttons: 1,
        clickCount: 1,
      });
      await path([from, [from[0] + 10, from[1] + 6]], 100, 1);
      const start = [from[0] + 10, from[1] + 6];
      const end = [from[0] + 40, from[1] + 220];
      results.push(
        await trace("panel-drag", () =>
          path([start, [from[0] + 200, from[1] + 120], end], 1500, 1),
        ),
      );
      await send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: end[0],
        y: end[1],
        button: "left",
        buttons: 0,
        clickCount: 1,
      });
    }
    const gl = await evaluate(
      `(() => { const c = document.createElement("canvas").getContext("webgl2"); const e = c?.getExtension("WEBGL_debug_renderer_info"); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown"; })()`,
    );
    return { url, size, renderer: gl, results: Object.fromEntries(results) };
  } finally {
    ws?.close();
    proc.kill();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!args.url) {
    console.error(
      "usage: node scripts/perf/trace.mjs --url http://127.0.0.1:<port>/ [--size WxH] [--json file]",
    );
    process.exit(2);
  }
  const report = await measure({
    url: args.url,
    size: args.size,
    log: (name, s) => console.log(name.padEnd(11), JSON.stringify(s)),
    raw: args.raw,
    why: args.why === "true",
  });
  console.log("renderer:", report.renderer);
  const over = overBudget(report.results);
  console.log(over.length ? `OVER BUDGET:\n  ${over.join("\n  ")}` : "All budgets met.");
  if (args.json) writeFileSync(args.json, `${JSON.stringify(report, null, 2)}\n`);
}
