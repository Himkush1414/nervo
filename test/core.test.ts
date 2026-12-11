import { describe, expect, it } from "vitest";
import { ORGANS } from "../src/ui/bodymap.js";
import { LINKS, NODES, nodeFor, REGIONS } from "../viewer/src/core.js";

describe("Brain Core catalogue", () => {
  it("connects every real Nervo organ to exactly one connected node", () => {
    for (const o of ORGANS) {
      const owners = NODES.filter((n) => n.organs.includes(o.id));
      expect(owners, o.id).toHaveLength(1);
      expect(owners[0]?.status).toBe("connected");
      expect(nodeFor(o.id)).toBe(owners[0]?.id);
    }
  });

  it("keeps planned nodes honest: no organs, a rating, a licence and a cost", () => {
    const planned = NODES.filter((n) => n.status === "planned");
    expect(planned.length).toBeGreaterThanOrEqual(8);
    for (const n of planned) {
      expect(n.organs, n.id).toEqual([]);
      expect(n.rating, n.id).toBeDefined();
      expect(n.licence.length, n.id).toBeGreaterThan(3);
      expect(n.cost, n.id).toMatch(/free/i);
    }
    for (const n of NODES) expect(n.cost, n.id).not.toMatch(/\$|paid plan|subscription required/i);
  });

  it("names every node once, on a known region with its own shape, and links only known nodes", () => {
    const ids = NODES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    const shapes = Object.values(REGIONS).map((r) => r.shape);
    expect(new Set(shapes).size).toBe(shapes.length);
    for (const [a, b] of LINKS) {
      expect(ids).toContain(a);
      expect(ids).toContain(b);
    }
    expect(NODES.find((n) => n.id === "mind")?.what).toMatch(/not a mind/);
  });
});
