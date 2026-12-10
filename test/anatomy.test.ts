import { describe, expect, it } from "vitest";
import { EDGES, ORGANS } from "../src/ui/bodymap.js";
import { anatomy, smooth } from "../viewer/src/anatomy.js";

describe("procedural anatomy", () => {
  it("is deterministic for a seed and different for another", () => {
    expect(JSON.stringify(anatomy(1414))).toBe(JSON.stringify(anatomy(1414)));
    expect(JSON.stringify(anatomy(7))).not.toBe(JSON.stringify(anatomy(1414)));
  });

  it("draws the same body for the README hero (cx 640) and the nerve map (cx 500)", () => {
    const hero = anatomy(1414, 640);
    const map = anatomy(1414, 500);
    const shift = (pts: [number, number, number][]) =>
      pts.map(([x, y, r]) => [Math.round((x - 140) * 1000), y, r]);
    const fix = (pts: [number, number, number][]) =>
      pts.map(([x, y, r]) => [Math.round(x * 1000), y, r]);
    expect(fix(map.lit)).toEqual(shift(hero.lit));
    expect(map.armL).toEqual(hero.armL.map(([x, y]) => [x - 140, y]));
    expect(map.nerves.length).toBe(hero.nerves.length);
  });

  it("has a dense brain and a full set of nerves", () => {
    const a = anatomy();
    const brainPoints = a.brain.flat().length + a.lit.length;
    expect(brainPoints).toBe(1900);
    for (const [x, y] of [...a.brain.flat(), ...a.lit]) {
      expect(Math.abs(x - a.cx)).toBeLessThanOrEqual(94);
      expect(y).toBeGreaterThan(30);
      expect(y).toBeLessThan(160);
    }
    expect(a.nerves.length).toBeGreaterThan(300);
    expect(a.sulci.length).toBeGreaterThan(5);
  });

  it("places organs on the drawn body", () => {
    const a = anatomy(1414, 500);
    const at = (id: string) => {
      const o = ORGANS.find((x) => x.id === id);
      return [o?.x, o?.y];
    };
    expect(at("sense.cc-hooks")).toEqual(a.armL.at(-1)); // left hand
    expect(at("motor.init")).toEqual(a.armR.at(-1)); // right hand
    expect(at("motor.scaffold")).toEqual(a.legR.at(-1)); // right foot
    expect(at("reflex.linter")[0]).toBe(a.cx); // on the spinal cord
  });

  it("turns routes into smooth paths that start on the sending organ", () => {
    for (const e of EDGES) {
      const [x, y] = e.via[0] ?? [];
      expect(smooth(e.via).startsWith(`M${x} ${y}C`)).toBe(true);
    }
  });
});
