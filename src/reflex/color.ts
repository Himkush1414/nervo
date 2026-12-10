/** An sRGB colour with channels from 0 to 1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** A few CSS named colours (CSS Color 4 values). Unknown names are simply not evaluated. */
const NAMED: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  navy: "#000080",
  teal: "#008080",
  maroon: "#800000",
  olive: "#808000",
  lime: "#00ff00",
  aqua: "#00ffff",
  fuchsia: "#ff00ff",
  lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3",
  darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9",
  whitesmoke: "#f5f5f5",
  gainsboro: "#dcdcdc",
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function num(token: string, percentScale: number): number | undefined {
  const t = token.trim();
  if (t === "none") return 0;
  if (t.endsWith("%")) {
    const v = Number.parseFloat(t);
    return Number.isNaN(v) ? undefined : (v / 100) * percentScale;
  }
  const v = Number.parseFloat(t);
  return Number.isNaN(v) ? undefined : v;
}

function hue(token: string): number | undefined {
  const t = token.trim().toLowerCase();
  const v = Number.parseFloat(t);
  if (Number.isNaN(v)) return t === "none" ? 0 : undefined;
  if (t.endsWith("turn")) return v * 360;
  if (t.endsWith("grad")) return v * 0.9;
  if (t.endsWith("rad")) return (v * 180) / Math.PI;
  return v;
}

/** Splits "a b c / d" or "a, b, c, d" into channel tokens and alpha. */
function args(inner: string): { parts: string[]; alpha: string | undefined } {
  const [main = "", slash] = inner.split("/");
  const parts = main.includes(",")
    ? main.split(",").map((s) => s.trim())
    : main.trim().split(/\s+/);
  if (slash === undefined && parts.length === 4)
    return { parts: parts.slice(0, 3), alpha: parts[3] };
  return { parts, alpha: slash?.trim() };
}

function hexToRgba(hex: string): Rgba | undefined {
  const h = hex.replace("#", "");
  if (!/^[0-9a-f]+$/i.test(h) || ![3, 4, 6, 8].includes(h.length)) return undefined;
  const full = h.length <= 4 ? [...h].map((c) => c + c).join("") : h;
  const ch = (i: number) => Number.parseInt(full.slice(i, i + 2), 16) / 255;
  return { r: ch(0), g: ch(2), b: ch(4), a: full.length === 8 ? ch(6) : 1 };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** OKLab → linear sRGB → gamma-encoded sRGB (Björn Ottosson's published matrices). */
function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const enc = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return lin.map((x) => clamp01(enc(x))) as [number, number, number];
}

/** Parses one CSS colour value. Returns undefined for anything it can't evaluate (var(), currentColor…). */
export function parseColor(value: string): Rgba | undefined {
  const v = value.trim().toLowerCase();
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  if (v.startsWith("#")) return hexToRgba(v);
  const named = NAMED[v];
  if (named) return hexToRgba(named);
  const fn = /^([a-z]+)\((.*)\)$/.exec(v);
  if (!fn) return undefined;
  const [, name = "", inner = ""] = fn;
  const { parts, alpha } = args(inner);
  if (parts.length !== 3) return undefined;
  const a = alpha === undefined ? 1 : num(alpha, 1);
  if (a === undefined) return undefined;
  if (name === "rgb" || name === "rgba") {
    const [r, g, b] = parts.map((p) => num(p, 255));
    if (r === undefined || g === undefined || b === undefined) return undefined;
    return { r: clamp01(r / 255), g: clamp01(g / 255), b: clamp01(b / 255), a: clamp01(a) };
  }
  if (name === "hsl" || name === "hsla") {
    const h = hue(parts[0] ?? "");
    const s = num(parts[1] ?? "", 1);
    const l = num(parts[2] ?? "", 1);
    if (h === undefined || s === undefined || l === undefined) return undefined;
    // Unitless saturation/lightness (CSS Color 4) are on a 0-100 scale.
    const sv = (parts[1] ?? "").includes("%") ? s : s / 100;
    const lv = (parts[2] ?? "").includes("%") ? l : l / 100;
    const [r, g, b] = hslToRgb(((h % 360) + 360) % 360, clamp01(sv), clamp01(lv));
    return { r, g, b, a: clamp01(a) };
  }
  if (name === "oklch" || name === "oklab") {
    const L = num(parts[0] ?? "", 1);
    if (L === undefined) return undefined;
    let A: number | undefined;
    let B: number | undefined;
    if (name === "oklch") {
      const C = num(parts[1] ?? "", 0.4);
      const H = hue(parts[2] ?? "");
      if (C === undefined || H === undefined) return undefined;
      A = C * Math.cos((H * Math.PI) / 180);
      B = C * Math.sin((H * Math.PI) / 180);
    } else {
      A = num(parts[1] ?? "", 0.4);
      B = num(parts[2] ?? "", 0.4);
    }
    if (A === undefined || B === undefined) return undefined;
    const [r, g, b] = oklabToRgb(L, A, B);
    return { r, g, b, a: clamp01(a) };
  }
  return undefined;
}

const COLOR_TOKEN = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\([^)]*\)|\b[a-z]+\b/gi;

/** Finds every evaluable colour in a value such as "1px solid #e5e5e5". */
export function findColors(value: string): { text: string; color: Rgba }[] {
  const out: { text: string; color: Rgba }[] = [];
  for (const m of value.matchAll(COLOR_TOKEN)) {
    const color = parseColor(m[0]);
    if (color) out.push({ text: m[0], color });
  }
  return out;
}

/** True when the value contains a literal colour (hex or colour function). Named keywords don't count. */
export function hasLiteralColor(value: string): boolean {
  return /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i.test(value);
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * WCAG 2.x contrast ratio. A translucent foreground is blended over the
 * background first. Returns undefined when the background isn't opaque,
 * because the real colour behind it is unknown.
 */
export function contrastRatio(fg: Rgba, bg: Rgba): number | undefined {
  if (bg.a < 1) return undefined;
  const blended: Rgba = {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  };
  const [hi, lo] = [luminance(blended), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Saturation-like measure (0 grey … 1 vivid), for telling coloured glows from neutral shadows. */
export function chroma({ r, g, b }: Rgba): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

export function toHex({ r, g, b }: Rgba): string {
  const h = (n: number) =>
    Math.round(n * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}
