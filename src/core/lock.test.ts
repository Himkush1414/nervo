import { existsSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isNervoError } from "./errors.js";
import { withFileLock } from "./lock.js";

const target = () => join(mkdtempSync(join(tmpdir(), "nervo-lock-")), "events.jsonl");

describe("withFileLock", () => {
  it("runs the function, returns its value and removes the lock", () => {
    const p = target();
    expect(withFileLock(p, () => 7)).toBe(7);
    expect(existsSync(`${p}.lock`)).toBe(false);
  });

  it("removes the lock even when the function throws", () => {
    const p = target();
    expect(() =>
      withFileLock(p, () => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(existsSync(`${p}.lock`)).toBe(false);
  });

  it("times out while another holder keeps a fresh lock", () => {
    const p = target();
    writeFileSync(`${p}.lock`, "123");
    try {
      withFileLock(p, () => 1, { timeoutMs: 30 });
      expect.fail("should time out");
    } catch (e) {
      expect(isNervoError(e, "IO_ERROR")).toBe(true);
    }
  });

  it("breaks a stale lock left by a crashed process", () => {
    const p = target();
    writeFileSync(`${p}.lock`, "123");
    const old = new Date(Date.now() - 60_000);
    utimesSync(`${p}.lock`, old, old);
    expect(withFileLock(p, () => "ok", { timeoutMs: 200 })).toBe("ok");
  });
});
