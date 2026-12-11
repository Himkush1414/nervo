import { describe, expect, it } from "vitest";
import {
  bounds,
  classifyElements,
  nameElements,
  nodeName,
  parseElementParts,
  parseObj,
  toGltfSpace,
  vertexNormals,
} from "../scripts/anatomy/lib.mjs";

const table = (rows: string[][]) =>
  ["concept id\tname\telement file id", ...rows.map((r) => r.join("\t"))].join("\n");

describe("anatomy pipeline helpers", () => {
  it("reads element-part tables and names each mesh after its most specific concept", () => {
    const isa = parseElementParts(
      table([
        ["FMA5018", "bone organ", "FJ1"],
        ["FMA5018", "bone organ", "FJ2"],
        ["FMA24474", "right femur", "FJ1"],
        ["FMA24475", "left femur", "FJ2"],
      ]),
    );
    expect(isa.get("FMA5018")?.elements.size).toBe(2);
    const partof = parseElementParts(table([["FMA9", "lower limb", "FJ1"]]));
    const names = nameElements(isa, partof);
    expect(names.get("FJ1")).toMatchObject({ id: "FMA24474", name: "right femur" });
    expect(nodeName({ id: "FMA24474", name: "right femur" })).toBe("FMA24474 right femur");
  });

  it("puts each mesh on the first layer whose concepts contain it, and fails on unknown ids", () => {
    const sets: Record<string, string[]> = { A: ["FJ1", "FJ2"], B: ["FJ2", "FJ3"] };
    const lookup = (id: string) => sets[id];
    const layers = classifyElements(
      [
        { layer: "vessels", concepts: ["A"], exclude: ["B"] },
        { layer: "skeleton", concepts: ["B"] },
      ],
      lookup,
    );
    expect(Object.fromEntries(layers)).toEqual({
      FJ1: "vessels",
      FJ2: "skeleton",
      FJ3: "skeleton",
    });
    expect(() => classifyElements([{ layer: "x", concepts: ["Z"] }], lookup)).toThrow(/Z/);
  });

  it("parses OBJ faces (quads fanned, slashes and negative indices) and rejects bad indices", () => {
    const m = parseObj(
      "# c\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvn 0 0 1\nf 1//1 2//1 3//1 4//1\nf -4 -3 -2\n",
    );
    expect(m.positions).toHaveLength(12);
    expect([...m.indices]).toEqual([0, 1, 2, 0, 2, 3, 0, 1, 2]);
    expect(() => parseObj("v 0 0 0\nf 1 2 3\n")).toThrow(/out of range/);
  });

  it("turns BodyParts3D millimetres (z up, y back) into glTF metres (y up, facing +z)", () => {
    const out = toGltfSpace(new Float32Array([100, -50, 1700]), [0, 0, 0]);
    expect([...out].map((v) => Math.round(v * 1000) / 1000)).toEqual([0.1, 1.7, 0.05]);
    expect(bounds(new Float32Array([0, 1, 2, -1, 5, 0]))).toEqual({
      min: [-1, 1, 0],
      max: [0, 5, 2],
    });
  });

  it("computes smooth unit normals that face out of counter-clockwise triangles", () => {
    const n = vertexNormals(
      new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      new Uint32Array([0, 1, 2]),
    );
    expect([...n]).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  });
});
