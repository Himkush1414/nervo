import { describe, expect, it } from "vitest";
import { VERSION } from "./index.js";

describe("package entry", () => {
  it("exports a semver-shaped version string", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});
