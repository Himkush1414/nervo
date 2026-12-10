import { parseColor, toHex } from "./color.js";
import type { TokenInfo } from "./types.js";

/** Colour spaces allowed by the DTCG 2025.10 Color module. */
export const DTCG_COLOR_SPACES = [
  "srgb",
  "srgb-linear",
  "hsl",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "display-p3",
  "a98-rgb",
  "prophoto-rgb",
  "rec2020",
  "xyz-d65",
  "xyz-d50",
] as const;

const TYPES = [
  "color",
  "dimension",
  "fontFamily",
  "fontWeight",
  "duration",
  "cubicBezier",
  "number",
  "strokeStyle",
  "border",
  "transition",
  "shadow",
  "gradient",
  "typography",
] as const;

const WEIGHT_ALIASES = new Set([
  "thin",
  "hairline",
  "extra-light",
  "ultra-light",
  "light",
  "normal",
  "regular",
  "book",
  "medium",
  "semi-bold",
  "demi-bold",
  "bold",
  "extra-bold",
  "ultra-bold",
  "black",
  "heavy",
  "extra-black",
  "ultra-black",
]);

export interface TokenIssue {
  /** Dotted path of the token or group, e.g. "color.brand". */
  path: string;
  /** The JSON key to point at in the file. */
  key: string;
  message: string;
  fixHint?: string;
}

interface Token {
  path: string;
  key: string;
  type: string | undefined;
  value: unknown;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Walks groups and tokens, resolving inherited $type. */
function collect(
  node: Json,
  path: string[],
  inherited: string | undefined,
  tokens: Token[],
  issues: TokenIssue[],
): void {
  const groupType = typeof node.$type === "string" ? node.$type : inherited;
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith("$")) continue;
    const childPath = [...path, key];
    if (/[{}.]/.test(key)) {
      issues.push({
        path: childPath.join("."),
        key,
        message: `Token or group name "${key}" contains ".", "{" or "}", which DTCG forbids.`,
        fixHint: "Rename it with dashes, e.g. text-muted, or nest it as a group.",
      });
    }
    if (!isObj(child)) continue;
    if ("$value" in child) {
      tokens.push({
        path: childPath.join("."),
        key,
        type: typeof child.$type === "string" ? child.$type : groupType,
        value: child.$value,
      });
    } else collect(child, childPath, groupType, tokens, issues);
  }
}

const REF = /^\{([^{}]+)\}$/;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function checkValue(t: Token, byPath: Map<string, Token>, issues: TokenIssue[]): void {
  const at = (message: string, fixHint?: string) =>
    issues.push({
      path: t.path,
      key: t.key,
      message: `${t.path}: ${message}`,
      ...(fixHint ? { fixHint } : {}),
    });
  if (typeof t.value === "string" && REF.test(t.value)) {
    const target = REF.exec(t.value)?.[1] ?? "";
    if (!byPath.has(target)) at(`reference {${target}} points to a token that doesn't exist.`);
    return;
  }
  if (t.type === undefined) {
    at("has no $type, and no parent group sets one.", 'Add "$type" to the token or its group.');
    return;
  }
  if (!(TYPES as readonly string[]).includes(t.type)) {
    at(`unknown $type "${t.type}".`);
    return;
  }
  const v = t.value;
  switch (t.type) {
    case "color": {
      if (typeof v === "string") {
        at(
          "colours are objects in DTCG 2025.10, not strings.",
          `Use {"colorSpace": "srgb", "components": [r, g, b], "hex": "${v.startsWith("#") ? v : "#rrggbb"}"} with components from 0 to 1.`,
        );
        return;
      }
      if (!isObj(v) || !(DTCG_COLOR_SPACES as readonly string[]).includes(String(v.colorSpace))) {
        at("colour needs a known colorSpace, such as srgb or oklch.");
        return;
      }
      const comps = v.components;
      if (
        !Array.isArray(comps) ||
        comps.length !== 3 ||
        !comps.every((c) => isNum(c) || c === "none")
      ) {
        at('colour components must be three numbers (or "none").');
      }
      if (v.alpha !== undefined && !(isNum(v.alpha) && v.alpha >= 0 && v.alpha <= 1))
        at("alpha must be from 0 to 1.");
      if (v.hex !== undefined && !(typeof v.hex === "string" && /^#[0-9a-fA-F]{6}$/.test(v.hex))) {
        at("hex fallback must be a 6-digit #rrggbb string.");
      }
      return;
    }
    case "dimension":
    case "duration": {
      const units = t.type === "dimension" ? ["px", "rem"] : ["ms", "s"];
      if (!isObj(v) || !isNum(v.value) || !units.includes(String(v.unit))) {
        const shown = typeof v === "string" ? `"${v}"` : JSON.stringify(v);
        at(
          `${t.type} must be {"value": number, "unit": ${units.map((u) => `"${u}"`).join(" or ")}}, got ${shown}.`,
        );
      }
      return;
    }
    case "fontFamily":
      if (
        !(
          typeof v === "string" ||
          (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string"))
        )
      ) {
        at("fontFamily must be a string or a list of strings.");
      }
      return;
    case "fontWeight":
      if (
        !((isNum(v) && v >= 1 && v <= 1000) || (typeof v === "string" && WEIGHT_ALIASES.has(v)))
      ) {
        at("fontWeight must be a number from 1 to 1000 or a named weight such as bold.");
      }
      return;
    case "number":
      if (!isNum(v)) at("number tokens need a JSON number.");
      return;
    case "cubicBezier":
      if (!(Array.isArray(v) && v.length === 4 && v.every(isNum)))
        at("cubicBezier must be four numbers.");
      return;
    default:
      return; // Composite types: accepted without deep checks in v0.1.
  }
}

/** Validates a parsed tokens file against the DTCG 2025.10 rules Nervo knows. */
export function validateDtcg(json: unknown): TokenIssue[] {
  const issues: TokenIssue[] = [];
  if (!isObj(json))
    return [{ path: "", key: "", message: "The tokens file must be a JSON object." }];
  const tokens: Token[] = [];
  collect(json, [], undefined, tokens, issues);
  const byPath = new Map(tokens.map((t) => [t.path, t]));
  for (const t of tokens) checkValue(t, byPath, issues);
  return issues;
}

function resolve(t: Token, byPath: Map<string, Token>, depth = 0): Token | undefined {
  if (typeof t.value === "string" && REF.test(t.value) && depth < 10) {
    const target = byPath.get(REF.exec(t.value)?.[1] ?? "");
    return target ? resolve(target, byPath, depth + 1) : undefined;
  }
  return t;
}

function dimensionPx(v: unknown): number | undefined {
  if (!isObj(v) || !isNum(v.value)) return undefined;
  return v.unit === "rem" ? v.value * 16 : v.unit === "px" ? v.value : undefined;
}

function colorHex(v: unknown): string | undefined {
  if (typeof v === "string") {
    const c = parseColor(v);
    return c ? toHex(c) : undefined;
  }
  if (!isObj(v)) return undefined;
  if (typeof v.hex === "string") return v.hex.toLowerCase();
  const comps = v.components;
  if (v.colorSpace === "srgb" && Array.isArray(comps) && comps.every(isNum)) {
    const [r = 0, g = 0, b = 0] = comps as number[];
    return toHex({ r, g, b, a: 1 });
  }
  return undefined;
}

/** Extracts the facts checks need. Lenient: works on imperfect files too. */
export function tokenInfo(json: unknown): TokenInfo {
  const info: TokenInfo = { colors: [], spacePx: [], fontSizesPx: [] };
  if (!isObj(json)) return info;
  const tokens: Token[] = [];
  collect(json, [], undefined, tokens, []);
  const byPath = new Map(tokens.map((t) => [t.path, t]));
  for (const t of tokens) {
    const r = resolve(t, byPath);
    if (!r) continue;
    const type = r.type ?? t.type;
    const top = t.path.split(".")[0]?.toLowerCase() ?? "";
    if (type === "color") {
      const hex = colorHex(r.value);
      if (hex) info.colors.push(hex);
    } else if (type === "dimension") {
      const px = dimensionPx(r.value);
      if (px === undefined) continue;
      if (/^(space|spacing|size|sizes|gap)$/.test(top)) info.spacePx.push(px);
      if (/font-?size|^type$|^text$|^font$/i.test(top) || /font-?size/i.test(t.path))
        info.fontSizesPx.push(px);
    }
  }
  const uniq = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);
  info.spacePx = uniq(info.spacePx);
  info.fontSizesPx = uniq(info.fontSizesPx);
  info.colors = [...new Set(info.colors)];
  return info;
}
