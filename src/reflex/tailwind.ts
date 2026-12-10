/**
 * A small table of Tailwind default-theme facts (sizes in px at a 16px root)
 * written for Nervo's checks. It covers the utilities the rules care about,
 * not the whole framework.
 */

export interface Utility {
  /** Variants in order, e.g. ["md", "hover"] for "md:hover:text-sm". */
  variants: string[];
  /** The utility without variants or "!" prefix, e.g. "text-sm". */
  name: string;
  raw: string;
}

/** Splits "md:hover:!text-sm" into variants and name; brackets may contain colons. */
export function parseUtility(raw: string): Utility {
  const parts: string[] = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === ":" && depth === 0) {
      parts.push(raw.slice(last, i));
      last = i + 1;
    }
  }
  const name = raw.slice(last).replace(/^!|!$/g, "");
  return { variants: parts, name, raw };
}

const FONT_SIZE: Record<string, number> = {
  xs: 12,
  sm: 14,
  base: 16,
  lg: 18,
  xl: 20,
  "2xl": 24,
  "3xl": 30,
  "4xl": 36,
  "5xl": 48,
  "6xl": 60,
  "7xl": 72,
  "8xl": 96,
  "9xl": 128,
};

/** Converts an arbitrary value like "13px" or "0.8rem" to px. */
export function cssLengthPx(value: string, rootPx = 16): number | undefined {
  const m = /^(-?\d*\.?\d+)(px|rem|em)?$/.exec(value.trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  return m[2] === "rem" || m[2] === "em" ? n * rootPx : m[2] === "px" || n === 0 ? n : undefined;
}

/** Font size in px for text-* utilities (theme or arbitrary), else undefined. */
export function fontSizePx(name: string): number | undefined {
  const m = /^text-(.+)$/.exec(name);
  if (!m?.[1]) return undefined;
  const key = m[1].split("/")[0] ?? "";
  if (key in FONT_SIZE) return FONT_SIZE[key];
  const arb = /^\[(.+)\]$/.exec(key);
  return arb?.[1] ? cssLengthPx(arb[1]) : undefined;
}

/** Spacing-scale value in px: 4px per step, plus "px" and arbitrary values. */
function spacingPx(token: string): number | undefined {
  if (token === "px") return 1;
  if (token === "0") return 0;
  if (/^\d+(\.\d+)?$/.test(token)) return Number(token) * 4;
  const arb = /^\[(.+)\]$/.exec(token);
  return arb?.[1] ? cssLengthPx(arb[1]) : undefined;
}

/** Width/height in px for w-, h-, size-, min-w-, min-h- utilities. */
export function boxSizePx(
  name: string,
): { axis: "w" | "h" | "both"; min: boolean; px: number } | undefined {
  const m = /^(min-)?(w|h|size)-(.+)$/.exec(name);
  if (!m?.[3]) return undefined;
  const px = spacingPx(m[3]);
  if (px === undefined) return undefined;
  return { axis: m[2] === "size" ? "both" : (m[2] as "w" | "h"), min: Boolean(m[1]), px };
}

/** Padding in px for p-, px-, py-, pt-… utilities. */
export function paddingPx(name: string): number | undefined {
  const m = /^p[xytrblse]?-(.+)$/.exec(name);
  return m?.[1] ? spacingPx(m[1]) : undefined;
}

export const isOutlineRemoval = (u: Utility) =>
  u.name === "outline-none" || u.name === "outline-hidden";

/** A focus style that replaces a removed outline: ring, outline, shadow or border under focus/focus-visible. */
export function isFocusReplacement(u: Utility): boolean {
  if (!u.variants.some((v) => v === "focus-visible" || v === "focus" || v === "focus-within"))
    return false;
  if (isOutlineRemoval(u)) return false;
  return /^(ring|outline|shadow|border|underline|bg-)/.test(u.name);
}

/** Endless decorative animations. animate-spin is left out: it usually means "loading". */
export const isDecorativeInfinite = (u: Utility) => /^animate-(ping|pulse|bounce)$/.test(u.name);

export const isAnimation = (u: Utility) =>
  /^animate-(?!none)/.test(u.name) || /^transition/.test(u.name);

export const hasMotionReduce = (utilities: Utility[]) =>
  utilities.some((u) => u.variants.includes("motion-reduce") || u.variants.includes("motion-safe"));

export const setsAspectRatio = (u: Utility) => /^aspect-/.test(u.name);

/** max-w-* in ch (prose is 65ch), else undefined. */
export function maxWidthCh(name: string): number | undefined {
  if (name === "max-w-prose") return 65;
  const arb = /^max-w-\[(\d+(?:\.\d+)?)ch\]$/.exec(name);
  return arb ? Number(arb[1]) : undefined;
}

export const isGradientBg = (u: Utility) => /^bg-(gradient-to-|linear-|radial|conic)/.test(u.name);
export const isBgClipText = (u: Utility) => u.name === "bg-clip-text";

/** Arbitrary shadow with zero offsets, e.g. shadow-[0_0_30px_#a855f7]. */
export function arbitraryShadow(u: Utility): string | undefined {
  const m = /^(?:shadow|drop-shadow)-\[(.+)\]$/.exec(u.name);
  return m?.[1]?.replace(/_/g, " ");
}

/** Arbitrary colour for text-[…] or bg-[…], e.g. text-[#aaa]. */
export function arbitraryColor(u: Utility, prefix: "text" | "bg" | "border"): string | undefined {
  const m = new RegExp(
    `^${prefix}-\\[(#[0-9a-fA-F]{3,8}|(?:rgb|hsl|oklch)a?\\([^\\]]+\\))\\]$`,
  ).exec(u.name);
  return m?.[1]?.replace(/_/g, " ");
}

export function utilities(classes: string[]): Utility[] {
  return classes.map(parseUtility);
}
