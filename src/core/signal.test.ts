import { describe, expect, it } from "vitest";
import { isNervoError } from "./errors.js";
import { createSignal, MAX_SIGNAL_BYTES, signalSchema } from "./signal.js";

describe("createSignal", () => {
  it("builds a valid envelope that starts its own trace", () => {
    const s = createSignal("lint.summary", "reflex.linter", { files: 1 });
    expect(signalSchema.safeParse(s).success).toBe(true);
    expect(s.v).toBe(1);
    expect(s.traceId).toBe(s.id);
    expect(s.parentId).toBeUndefined();
  });

  it("joins an existing trace and records its parent", () => {
    const first = createSignal("cc.file.written", "sense.cc-hooks", { path: "a.css" });
    const next = createSignal(
      "lint.request",
      "sense.cc-hooks",
      {},
      {
        traceId: first.traceId,
        parentId: first.id,
      },
    );
    expect(next.traceId).toBe(first.id);
    expect(next.parentId).toBe(first.id);
  });

  it("uses the given clock", () => {
    const s = createSignal("health.beat", "runtime.heart", {}, { now: new Date(0) });
    expect(s.ts).toBe("1970-01-01T00:00:00.000Z");
  });

  it("rejects bad nerve names and organ ids", () => {
    expect(() => createSignal("NoDots", "reflex.linter", {})).toThrow(/Invalid signal/);
    expect(() => createSignal("lint.finding", "Bad Organ", {})).toThrow(/Invalid signal/);
  });

  it("rejects signals over the size limit with a helpful message", () => {
    try {
      createSignal("lint.summary", "reflex.linter", { big: "x".repeat(MAX_SIGNAL_BYTES) });
      expect.fail("should throw");
    } catch (e) {
      expect(isNervoError(e, "INVALID_SIGNAL")).toBe(true);
      expect(String(e)).toMatch(/blob file/);
    }
  });
});
