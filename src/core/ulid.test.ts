import { describe, expect, it } from "vitest";
import { createUlidFactory, isUlid, ulid, ulidTime } from "./ulid.js";

describe("ulid", () => {
  it("produces 26 Crockford base32 characters", () => {
    const id = ulid();
    expect(id).toHaveLength(26);
    expect(isUlid(id)).toBe(true);
  });

  it("encodes the creation time so it can be read back", () => {
    const make = createUlidFactory(() => 1_765_000_000_000);
    expect(ulidTime(make())).toBe(1_765_000_000_000);
  });

  it("stays strictly increasing within the same millisecond", () => {
    const make = createUlidFactory(() => 42);
    const ids = Array.from({ length: 1000 }, make);
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sorts by time across milliseconds", () => {
    let t = 1000;
    const make = createUlidFactory(() => t);
    const a = make();
    t = 1001;
    const b = make();
    expect(a < b).toBe(true);
  });

  it("rejects times outside the 48-bit range", () => {
    expect(() => createUlidFactory(() => -1)()).toThrow(RangeError);
    expect(() => createUlidFactory(() => 2 ** 48)()).toThrow(RangeError);
  });

  it("rejects malformed ids", () => {
    expect(isUlid("not-a-ulid")).toBe(false);
    expect(isUlid(`${"0".repeat(25)}I`)).toBe(false);
    expect(() => ulidTime("bad")).toThrow(TypeError);
  });
});
