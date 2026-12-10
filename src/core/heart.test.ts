import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "./bus.js";
import { startHeart } from "./heart.js";
import { NerveRegistry } from "./nerves.js";
import type { Signal } from "./signal.js";

describe("startHeart", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("beats immediately, then on every interval, until stopped", () => {
    const bus = new EventBus({ registry: new NerveRegistry() });
    const beats: Signal[] = [];
    bus.on("health.beat", (s) => beats.push(s));
    const stop = startHeart({ bus, organ: "runtime.heart", intervalMs: 1000 });
    expect(beats).toHaveLength(1);
    vi.advanceTimersByTime(3000);
    expect(beats).toHaveLength(4);
    stop();
    vi.advanceTimersByTime(5000);
    expect(beats).toHaveLength(4);
  });

  it("includes status and metrics from the callbacks", () => {
    const bus = new EventBus({ registry: new NerveRegistry() });
    const beats: Signal[] = [];
    bus.on("health.beat", (s) => beats.push(s));
    const stop = startHeart({
      bus,
      organ: "view.server",
      intervalMs: 500,
      status: () => "degraded",
      metrics: () => ({ clients: 2 }),
    });
    expect(beats[0]?.payload).toEqual({
      organ: "view.server",
      status: "degraded",
      metrics: { clients: 2 },
    });
    expect(beats[0]?.source).toBe("view.server");
    stop();
  });
});
