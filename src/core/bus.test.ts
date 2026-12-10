import { describe, expect, it, vi } from "vitest";
import { EventBus, filter, rateLimit } from "./bus.js";
import { NerveRegistry } from "./nerves.js";
import type { Signal } from "./signal.js";

const beat = { organ: "runtime.heart", status: "ok" } as const;
const file = { path: "src/a.css", tool: "Write" };

function bus(sink?: (s: Signal) => void) {
  return new EventBus({ registry: new NerveRegistry(), ...(sink ? { sink } : {}) });
}

describe("EventBus", () => {
  it("delivers to nerve subscribers and wildcard subscribers, then to the sink", () => {
    const sink = vi.fn();
    const b = bus(sink);
    const one = vi.fn();
    const all = vi.fn();
    b.on("cc.file.written", one);
    b.on("*", all);
    const s = b.emit("cc.file.written", "sense.cc-hooks", file);
    expect(one).toHaveBeenCalledWith(s);
    expect(all).toHaveBeenCalledWith(s);
    expect(sink).toHaveBeenCalledWith(s);
  });

  it("rejects invalid payloads and unknown nerves", () => {
    const b = bus();
    expect(() => b.emit("cc.file.written", "sense.cc-hooks", { path: 1 })).toThrow(
      /Invalid payload/,
    );
    expect(() => b.emit("no.such", "x.y", {})).toThrow(/Unknown nerve/);
    expect(() => b.on("no.such", () => {})).toThrow(/Unknown nerve/);
  });

  it("unsubscribes", () => {
    const b = bus();
    const h = vi.fn();
    const off = b.on("health.beat", h);
    off();
    b.emit("health.beat", "runtime.heart", beat);
    expect(h).not.toHaveBeenCalled();
  });

  it("isolates a throwing subscriber and raises pain.error in the same trace", () => {
    const b = bus();
    const good = vi.fn();
    const pains: Signal[] = [];
    b.on("cc.file.written", () => {
      throw new Error("boom");
    });
    b.on("cc.file.written", good);
    b.on("pain.error", (s) => pains.push(s));
    const s = b.emit("cc.file.written", "sense.cc-hooks", file);
    expect(good).toHaveBeenCalled();
    expect(pains).toHaveLength(1);
    expect(pains[0]?.traceId).toBe(s?.traceId);
    expect(pains[0]?.parentId).toBe(s?.id);
    expect((pains[0]?.payload as { message: string } | undefined)?.message).toMatch(/boom/);
  });

  it("never loops when a pain.error subscriber throws", () => {
    const b = bus();
    const pains = vi.fn(() => {
      throw new Error("pain handler broken");
    });
    b.on("pain.error", pains);
    b.on("health.beat", () => {
      throw new Error("x");
    });
    b.emit("health.beat", "runtime.heart", beat);
    expect(pains).toHaveBeenCalledTimes(1);
  });

  it("turns a failing sink into pain without losing delivery", () => {
    const b = new EventBus({
      registry: new NerveRegistry(),
      sink: (s) => {
        if (s.nerve !== "pain.error") throw new Error("disk full");
      },
    });
    const h = vi.fn();
    const pains = vi.fn();
    b.on("health.beat", h);
    b.on("pain.error", pains);
    b.emit("health.beat", "runtime.heart", beat);
    expect(h).toHaveBeenCalled();
    expect(pains).toHaveBeenCalled();
  });
});

describe("middleware", () => {
  it("filter drops signals", () => {
    const b = bus();
    b.use(filter((s) => s.source !== "noisy.organ"));
    const h = vi.fn();
    b.on("cc.file.written", h);
    expect(b.emit("cc.file.written", "noisy.organ", file)).toBeUndefined();
    b.emit("cc.file.written", "sense.cc-hooks", file);
    expect(h).toHaveBeenCalledTimes(1);
  });

  it("rateLimit caps signals per source and nerve per second but never health or pain", () => {
    let t = 0;
    const b = bus();
    b.use(rateLimit(3, () => t));
    const h = vi.fn();
    b.on("cc.file.written", h);
    for (let i = 0; i < 10; i++) b.emit("cc.file.written", "sense.cc-hooks", file);
    expect(h).toHaveBeenCalledTimes(3);
    t = 1500;
    b.emit("cc.file.written", "sense.cc-hooks", file);
    expect(h).toHaveBeenCalledTimes(4);
    const beats = vi.fn();
    b.on("health.beat", beats);
    for (let i = 0; i < 10; i++) b.emit("health.beat", "runtime.heart", beat);
    expect(beats).toHaveBeenCalledTimes(10);
  });
});
