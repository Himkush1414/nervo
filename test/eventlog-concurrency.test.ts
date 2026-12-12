import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readEventLog } from "../src/core/eventlog.js";

const WRITERS = 4;
const APPENDS = 500;

// Child processes import the built JS from dist/, which test/global-setup.ts
// builds once before any test runs. Rebuilding here raced with other test files
// that run the built CLI in parallel (they read half-written modules).

function runWriter(logPath: string, n: number): Promise<number> {
  const distUrl = new URL(`file://${resolve("dist/core")}/`);
  const code = `
    const { EventLogWriter } = await import(${JSON.stringify(new URL("eventlog.js", distUrl).href)});
    const { createSignal } = await import(${JSON.stringify(new URL("signal.js", distUrl).href)});
    const w = new EventLogWriter(${JSON.stringify(logPath)}, { maxBytes: 1e9 });
    for (let i = 0; i < ${APPENDS}; i++) {
      w.append(createSignal("health.beat", "test.writer-${n}", { organ: "test.writer-${n}", status: "ok", metrics: { i } }));
    }
  `;
  return new Promise((res, rej) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
      stdio: "inherit",
    });
    child.on("error", rej);
    child.on("exit", (c) => res(c ?? -1));
  });
}

describe("event log under concurrent writers", () => {
  it(`${WRITERS} processes × ${APPENDS} appends produce no torn or lost lines`, async () => {
    const root = mkdtempSync(join(tmpdir(), "nervo-conc-"));
    writeFileSync(join(root, "package.json"), "{}");
    const logPath = join(root, ".nervo", "events.jsonl");
    const codes = await Promise.all(
      Array.from({ length: WRITERS }, (_, n) => runWriter(logPath, n)),
    );
    expect(codes).toEqual(Array(WRITERS).fill(0));
    const { signals, skipped } = readEventLog(logPath);
    expect(skipped).toBe(0);
    expect(signals).toHaveLength(WRITERS * APPENDS);
    for (let n = 0; n < WRITERS; n++) {
      const mine = signals.filter((s) => s.source === `test.writer-${n}`);
      const order = mine.map((s) => (s.payload as { metrics: { i: number } }).metrics.i);
      expect(order).toEqual([...Array(APPENDS).keys()]);
    }
  }, 60_000);
});
