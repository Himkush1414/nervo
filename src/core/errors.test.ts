import { describe, expect, it } from "vitest";
import { errorMessage, isNervoError, NervoError } from "./errors.js";

describe("NervoError", () => {
  it("keeps code, message, details and cause", () => {
    const cause = new Error("disk full");
    const err = new NervoError("IO_ERROR", "Could not write the event log", { file: "x" }, cause);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("NervoError");
    expect(err.code).toBe("IO_ERROR");
    expect(err.details).toEqual({ file: "x" });
    expect(err.cause).toBe(cause);
  });

  it("is recognised by isNervoError, with or without a code", () => {
    const err = new NervoError("UNKNOWN_NERVE", "no such nerve");
    expect(isNervoError(err)).toBe(true);
    expect(isNervoError(err, "UNKNOWN_NERVE")).toBe(true);
    expect(isNervoError(err, "IO_ERROR")).toBe(false);
    expect(isNervoError(new Error("x"))).toBe(false);
  });
});

describe("errorMessage", () => {
  it("handles errors, strings and anything else", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("plain")).toBe("plain");
    expect(errorMessage(42)).toBe("Unknown error");
  });
});
