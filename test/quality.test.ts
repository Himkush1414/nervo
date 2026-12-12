import { describe, expect, it } from "vitest";
import { AdaptiveResolution } from "../viewer/src/quality.js";

/** Feed frames `ms` apart for `seconds`, starting at `from`; returns the last ratio change. */
function run(q: AdaptiveResolution, ms: number, seconds: number, from = 0): number | undefined {
  let changed: number | undefined;
  for (let t = from + ms; t <= from + seconds * 1000; t += ms) changed = q.frame(ms, t) ?? changed;
  return changed;
}

describe("adaptive resolution", () => {
  it("steps down after 2 s of slow frames, not before", () => {
    const q = new AdaptiveResolution({ max: 2 });
    expect(run(q, 30, 1.5)).toBeUndefined();
    expect(run(q, 30, 1, 1500)).toBe(1.75);
    expect(q.ratio).toBe(1.75);
  });

  it("keeps stepping down to the floor while frames stay slow, then stops", () => {
    const q = new AdaptiveResolution({ max: 1.5 });
    run(q, 40, 30);
    expect(q.ratio).toBe(0.75);
  });

  it("steps back up after 4 s of fast frames, up to the cap", () => {
    const q = new AdaptiveResolution({ max: 2 });
    run(q, 30, 5);
    const low = q.ratio;
    expect(low).toBeLessThan(2);
    run(q, 8, 60, 5000);
    expect(q.ratio).toBe(2);
  });

  it("ignores idle gaps, so a still scene never changes resolution", () => {
    const q = new AdaptiveResolution({ max: 2 });
    for (let t = 0; t < 60_000; t += 500) expect(q.frame(500, t)).toBeUndefined();
    expect(q.ratio).toBe(2);
  });

  it("low power caps the ratio at 1, and lifting it restores the device cap", () => {
    const q = new AdaptiveResolution({ max: 2 });
    expect(q.setMax(1)).toBe(1);
    run(q, 8, 30);
    expect(q.ratio).toBe(1);
    expect(q.setMax(2)).toBe(2);
  });
});
