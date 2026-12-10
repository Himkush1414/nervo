import { describe, expect, it } from "vitest";
import {
  arbitraryColor,
  arbitraryShadow,
  boxSizePx,
  cssLengthPx,
  fontSizePx,
  hasMotionReduce,
  isDecorativeInfinite,
  isFocusReplacement,
  isOutlineRemoval,
  maxWidthCh,
  paddingPx,
  parseUtility,
  utilities,
} from "./tailwind.js";

describe("parseUtility", () => {
  it("splits variants and keeps colons inside brackets", () => {
    expect(parseUtility("md:hover:!text-sm")).toMatchObject({
      variants: ["md", "hover"],
      name: "text-sm",
    });
    expect(parseUtility("[&:hover]:underline").variants).toEqual(["[&:hover]"]);
    expect(parseUtility("bg-[url(a:b)]").name).toBe("bg-[url(a:b)]");
  });
});

describe("sizes", () => {
  it("knows theme and arbitrary font sizes", () => {
    expect(fontSizePx("text-sm")).toBe(14);
    expect(fontSizePx("text-base/7")).toBe(16);
    expect(fontSizePx("text-[13px]")).toBe(13);
    expect(fontSizePx("text-[0.75rem]")).toBe(12);
    expect(fontSizePx("text-red-500")).toBeUndefined();
  });

  it("knows box sizes and padding", () => {
    expect(boxSizePx("h-5")).toEqual({ axis: "h", min: false, px: 20 });
    expect(boxSizePx("size-6")).toEqual({ axis: "both", min: false, px: 24 });
    expect(boxSizePx("min-h-[44px]")).toEqual({ axis: "h", min: true, px: 44 });
    expect(boxSizePx("w-full")).toBeUndefined();
    expect(paddingPx("p-1")).toBe(4);
    expect(paddingPx("px-2.5")).toBe(10);
  });

  it("converts css lengths", () => {
    expect(cssLengthPx("1.5rem")).toBe(24);
    expect(cssLengthPx("0")).toBe(0);
    expect(cssLengthPx("10vw")).toBeUndefined();
  });
});

describe("behaviour flags", () => {
  it("detects outline removal and focus replacements", () => {
    expect(isOutlineRemoval(parseUtility("focus:outline-none"))).toBe(true);
    expect(isFocusReplacement(parseUtility("focus-visible:ring-2"))).toBe(true);
    expect(isFocusReplacement(parseUtility("focus-visible:outline-none"))).toBe(false);
    expect(isFocusReplacement(parseUtility("hover:ring-2"))).toBe(false);
  });

  it("detects endless decoration, motion variants and prose width", () => {
    expect(isDecorativeInfinite(parseUtility("animate-ping"))).toBe(true);
    expect(isDecorativeInfinite(parseUtility("animate-spin"))).toBe(false);
    expect(hasMotionReduce(utilities(["animate-pulse", "motion-reduce:animate-none"]))).toBe(true);
    expect(maxWidthCh("max-w-prose")).toBe(65);
    expect(maxWidthCh("max-w-[90ch]")).toBe(90);
  });

  it("reads arbitrary shadows and colours", () => {
    expect(arbitraryShadow(parseUtility("shadow-[0_0_30px_#a855f7]"))).toBe("0 0 30px #a855f7");
    expect(arbitraryColor(parseUtility("text-[#aaa]"), "text")).toBe("#aaa");
    expect(arbitraryColor(parseUtility("bg-[rgb(0_0_0)]"), "bg")).toBe("rgb(0 0 0)");
    expect(arbitraryColor(parseUtility("text-white"), "text")).toBeUndefined();
  });
});
