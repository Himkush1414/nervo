import { describe, expect, it } from "vitest";
import { centreZone, placePanel } from "../viewer/src/panels.js";

const view = { w: 1366, h: 768 };
const zone = centreZone(view);
const overlapsZone = (b: { x: number; y: number; w: number; h: number }) =>
  b.x < zone.x + zone.w && zone.x < b.x + b.w && b.y < zone.y + zone.h && zone.y < b.y + b.h;

describe("floating panels keep clear of the figure's centre", () => {
  it("the centre zone is a middle column, 15 to 80 % down", () => {
    expect(zone.x + zone.w / 2).toBeCloseTo(view.w / 2);
    expect(zone.y).toBeCloseTo(view.h * 0.15);
    expect(zone.y + zone.h).toBeCloseTo(view.h * 0.8);
  });

  it("leaves a panel dropped clear of the centre where it is", () => {
    expect(placePanel({ x: 100, y: 80, w: 400, h: 300 }, view)).toEqual({
      x: 100,
      y: 80,
      w: 400,
      h: 300,
    });
  });

  it("pushes a panel dropped on the centre out to the side it was dropped on", () => {
    const left = placePanel({ x: 520, y: 200, w: 300, h: 240 }, view);
    expect(overlapsZone(left)).toBe(false);
    expect(left.x + left.w).toBeLessThanOrEqual(zone.x);
    const right = placePanel({ x: 600, y: 200, w: 300, h: 240 }, view);
    expect(overlapsZone(right)).toBe(false);
    expect(right.x).toBeGreaterThanOrEqual(zone.x + zone.w);
  });

  it("keeps a panel inside the window", () => {
    const b = placePanel({ x: -200, y: 900, w: 300, h: 200 }, view);
    expect(b.x).toBe(8);
    expect(b.y).toBe(view.h - 200 - 8);
  });

  it("on a window too narrow to keep the centre clear, the panel stays put", () => {
    const narrow = { w: 600, h: 800 };
    const b = placePanel({ x: 100, y: 200, w: 400, h: 300 }, narrow);
    expect(b).toEqual({ x: 100, y: 200, w: 400, h: 300 });
  });
});
