import {
  chroma,
  contrastRatio,
  findColors,
  hasLiteralColor,
  parseColor,
  type Rgba,
} from "../color.js";
import { baseSelector, hasPseudo } from "../css.js";
import {
  arbitraryColor,
  arbitraryShadow,
  boxSizePx,
  fontSizePx,
  hasMotionReduce,
  isBgClipText,
  isDecorativeInfinite,
  isFocusReplacement,
  isGradientBg,
  isOutlineRemoval,
  maxWidthCh,
} from "../tailwind.js";
import { type Check, numParam, type RawFinding } from "../types.js";
import {
  classed,
  decl,
  declAt,
  elAt,
  lengthPx,
  ruleAt,
  selectorText,
  splitCommas,
  styleRules,
  timesMs,
  tokens,
} from "./util.js";

const fmt = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");

/** The single background colour of a rule, if it has one and no image or gradient. */
function backgroundOf(rule: Parameters<typeof decl>[0]): Rgba | undefined {
  const bg = decl(rule, "background-color", "background");
  if (!bg || /gradient|url\(/i.test(bg.value)) return undefined;
  return findColors(bg.value)[0]?.color;
}

const contrastText: Check = {
  impl: "contrast-text",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const min = numParam(ctx, "min", 4.5);
    const minLarge = numParam(ctx, "minLarge", 3);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      const color = decl(rule, "color");
      const fg = color ? parseColor(color.value) : undefined;
      const bg = backgroundOf(rule);
      if (!color || !fg || !bg) continue;
      const ratio = contrastRatio(fg, bg);
      if (ratio === undefined) continue;
      const size = lengthPx(decl(rule, "font-size")?.value ?? "") ?? 0;
      const weight = decl(rule, "font-weight")?.value ?? "";
      const bold = weight === "bold" || weight === "bolder" || Number(weight) >= 700;
      const large = size >= 24 || (bold && size >= 18.66);
      const need = large ? minLarge : min;
      if (ratio < need) {
        out.push(
          declAt(
            color,
            `Text contrast ${fmt(ratio)}:1 is below ${need}:1 in ${selectorText(rule)}.`,
            large
              ? "Darken the text or lighten the background."
              : "Darken the text or lighten the background, or make the text large (24px+).",
          ),
        );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      const fgText = utils.map((u) => arbitraryColor(u, "text")).find(Boolean);
      const bgText = utils.map((u) => arbitraryColor(u, "bg")).find(Boolean);
      const fg = fgText ? parseColor(fgText) : undefined;
      const bg = bgText ? parseColor(bgText) : undefined;
      const ratio = fg && bg ? contrastRatio(fg, bg) : undefined;
      if (ratio !== undefined && ratio < min)
        out.push(elAt(el, `Text contrast ${fmt(ratio)}:1 is below ${min}:1.`));
    }
    return out;
  },
};

const CONTROL =
  /(^|[\s>+~,(])(input|select|textarea|button)\b|\.(btn|button)\b|\[role=["']?button/i;

/** Below this ratio two colours look the same. */
const SAME_COLOR = 1.1;

const contrastUi: Check = {
  impl: "contrast-ui",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const min = numParam(ctx, "min", 3);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      if (!CONTROL.test(selectorText(rule))) continue;
      const border = decl(rule, "border-color", "border", "border-bottom", "border-bottom-color");
      if (!border) continue;
      const edge = findColors(border.value)[0]?.color;
      const bg = backgroundOf(rule);
      if (!edge || !bg) continue;
      const ratio = contrastRatio(edge, bg);
      // A border the same colour as the fill is part of a solid control: its
      // visible edge is the fill against the page, which a static check can't
      // see. Skipping it avoids a floor false positive that can't be waived.
      if (ratio !== undefined && ratio < SAME_COLOR) continue;
      if (ratio !== undefined && ratio < min) {
        out.push(
          declAt(
            border,
            `Control border contrast ${fmt(ratio)}:1 is below ${min}:1 in ${selectorText(rule)}.`,
            "Use a darker border so the control's edge is visible.",
          ),
        );
      }
    }
    return out;
  },
};

const removesOutline = (v: string) => /^(none|0|0px)\b/i.test(v.trim());
const VISIBLE_FOCUS = [
  "outline",
  "outline-color",
  "outline-style",
  "outline-width",
  "box-shadow",
  "border",
  "border-color",
  "background",
  "background-color",
  "text-decoration",
];

const focusVisible: Check = {
  impl: "focus-visible",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const rules = styleRules(ctx);
    const replaced = new Set<string>();
    for (const r of rules) {
      for (const s of r.selectors) {
        if (
          hasPseudo(s, "focus-visible") &&
          r.decls.some((d) => VISIBLE_FOCUS.includes(d.prop) && !removesOutline(d.value))
        ) {
          replaced.add(baseSelector(s));
        }
      }
    }
    const out: RawFinding[] = [];
    for (const r of rules) {
      const off = r.decls.find(
        (d) =>
          (d.prop === "outline" || d.prop === "outline-style" || d.prop === "outline-width") &&
          removesOutline(d.value),
      );
      if (!off) continue;
      const focusSelectors = r.selectors.filter((s) => hasPseudo(s, "focus"));
      for (const s of focusSelectors) {
        if (!replaced.has(baseSelector(s))) {
          out.push(
            declAt(
              off,
              `Focus outline removed on ${s} with no :focus-visible replacement.`,
              `Add ${baseSelector(s)}:focus-visible { outline: 2px solid …; outline-offset: 2px; }`,
            ),
          );
        }
      }
    }
    for (const { el, utils } of classed(ctx)) {
      if (utils.some(isOutlineRemoval) && !utils.some(isFocusReplacement)) {
        out.push(
          elAt(
            el,
            "outline-none removes the focus outline with no visible replacement.",
            "Add focus-visible:ring-2 (or focus-visible:outline-2) with a visible colour.",
          ),
        );
      }
    }
    return out;
  },
};

const INTERACTIVE =
  /(^|[\s>+~,(])(button|a|input|select|summary)\b|\[role=["']?(button|link|checkbox|tab|switch)|\.[\w-]*(btn|button|toggle|close)[\w-]*/i;

const targetSize: Check = {
  impl: "target-size",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const min = numParam(ctx, "min", 24);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      if (!INTERACTIVE.test(selectorText(rule))) continue;
      const axis = (size: string, minProp: string) => {
        const s = decl(rule, size, minProp);
        const px = lengthPx(decl(rule, size)?.value ?? "");
        const minPx = lengthPx(decl(rule, minProp)?.value ?? "");
        const effective = Math.max(px ?? 0, minPx ?? 0);
        return s && (px !== undefined || minPx !== undefined) && effective < min
          ? { s, effective }
          : undefined;
      };
      const small = axis("width", "min-width") ?? axis("height", "min-height");
      if (small) {
        out.push(
          declAt(
            small.s,
            `Target in ${selectorText(rule)} is ${fmt(small.effective)}px, below ${min}px.`,
            `Make it at least ${min}×${min}px, or enlarge the clickable area.`,
          ),
        );
      }
    }
    const tags = new Set(["button", "a", "summary"]);
    for (const { el, utils } of classed(ctx)) {
      if (!tags.has(el.tag) && el.attrs.get("role")?.value !== "button") continue;
      const sizes = utils
        .filter((u) => u.variants.length === 0)
        .map((u) => boxSizePx(u.name))
        .filter((x) => x !== undefined);
      const minH = Math.max(0, ...sizes.filter((s) => s.min && s.axis !== "w").map((s) => s.px));
      const small = sizes.find((s) => !s.min && s.px < min && !(s.axis !== "w" && minH >= min));
      if (small)
        out.push(
          elAt(
            el,
            `Target is ${small.px}px, below ${min}px.`,
            `Use at least size-6 (24px), or add padding.`,
          ),
        );
    }
    return out;
  },
};

const MOTION_PROPS =
  /\b(all|transform|translate|scale|rotate|top|left|right|bottom|margin|inset|width|height)\b/i;

/** Does this declaration move things on screen? */
function moves(d: { prop: string; value: string }): boolean {
  const v = d.value.trim().toLowerCase();
  if (v === "none" || v === "0" || v === "0s" || v === "initial" || v === "unset") return false;
  if (d.prop === "animation" || d.prop === "animation-name") return true;
  if (d.prop === "transition-property") return MOTION_PROPS.test(v);
  if (d.prop === "transition") {
    return splitCommas(v).some((part) => {
      const first = tokens(part)[0] ?? "";
      // "transition: 300ms" (no property) means all properties.
      return /^\d/.test(first) || MOTION_PROPS.test(first);
    });
  }
  return false;
}

const reducedMotion: Check = {
  impl: "reduced-motion",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const guarded = ctx.file.sheets.some((s) =>
      s.atRules.some((a) => /prefers-reduced-motion/i.test(a)),
    );
    const out: RawFinding[] = [];
    if (!guarded) {
      for (const rule of styleRules(ctx)) {
        if (rule.atRules.some((a) => /prefers-reduced-motion:\s*no-preference/i.test(a))) continue;
        const d = rule.decls.find(moves);
        if (d) {
          out.push(
            declAt(
              d,
              `Motion in ${selectorText(rule)} has no prefers-reduced-motion fallback.`,
              "Add @media (prefers-reduced-motion: reduce) { … { animation: none; transition: none; } }",
            ),
          );
        }
      }
    }
    for (const { el, utils } of classed(ctx)) {
      const moving = utils.some(
        (u) => /^animate-(?!none)/.test(u.name) || /^transition(-all|-transform)?$/.test(u.name),
      );
      if (moving && !hasMotionReduce(utils)) {
        out.push(
          elAt(
            el,
            "Animated element has no motion-reduce variant.",
            "Add motion-reduce:animate-none or motion-reduce:transition-none.",
          ),
        );
      }
    }
    return out;
  },
};

const infiniteAnimation: Check = {
  impl: "infinite-animation",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      const d = rule.decls.find(
        (x) =>
          (x.prop === "animation" || x.prop === "animation-iteration-count") &&
          /\binfinite\b/i.test(x.value),
      );
      if (d)
        out.push(
          declAt(
            d,
            `Endless animation in ${selectorText(rule)}.`,
            "Run it once or a few times, or waive it if it shows ongoing work (like a spinner).",
          ),
        );
    }
    for (const { el, utils } of classed(ctx)) {
      const u = utils.find(isDecorativeInfinite);
      if (u)
        out.push(
          elAt(
            el,
            `${u.name} animates forever.`,
            "Remove it, or keep endless motion for real ongoing status.",
          ),
        );
    }
    return out;
  },
};

const durationRange: Check = {
  impl: "duration-range",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const min = numParam(ctx, "min", 100);
    const max = numParam(ctx, "max", 500);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      for (const d of rule.decls.filter(
        (x) => x.prop === "transition" || x.prop === "transition-duration",
      )) {
        const durations =
          d.prop === "transition"
            ? splitCommas(d.value).map((p) => timesMs(p)[0])
            : timesMs(d.value);
        const bad = durations.find((ms) => ms !== undefined && ms > 0 && (ms < min || ms > max));
        if (bad !== undefined)
          out.push(
            declAt(
              d,
              `Transition of ${fmt(bad)}ms is outside ${min}-${max}ms.`,
              `Use ${min}-${max}ms for interface transitions.`,
            ),
          );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      const u = utils.find((x) => {
        const m = /^duration-(\d+)$/.exec(x.name);
        return m && (Number(m[1]) < min || Number(m[1]) > max) && Number(m[1]) > 0;
      });
      if (u) out.push(elAt(el, `${u.name} is outside ${min}-${max}ms.`));
    }
    return out;
  },
};

const TEXT_CONTAINER =
  /(^|[\s>+~,])(p|article|main|blockquote|li)\b|\.(prose|content|article|post|entry|text|copy)\b/i;

const lineLength: Check = {
  impl: "line-length",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const minCh = numParam(ctx, "minCh", 45);
    const maxCh = numParam(ctx, "maxCh", 80);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      if (!TEXT_CONTAINER.test(selectorText(rule))) continue;
      const d = decl(rule, "max-width", "max-inline-size", "width", "inline-size");
      const m = d ? /^(\d*\.?\d+)ch$/.exec(d.value.trim()) : null;
      if (d && m) {
        const ch = Number(m[1]);
        if (ch < minCh || ch > maxCh)
          out.push(
            declAt(
              d,
              `Line length ${ch}ch is outside ${minCh}-${maxCh}ch.`,
              "Use about 60-75ch for running text.",
            ),
          );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      if (!["p", "article", "main", "section"].includes(el.tag)) continue;
      const ch = utils.map((u) => maxWidthCh(u.name)).find((x) => x !== undefined);
      if (ch !== undefined && (ch < minCh || ch > maxCh))
        out.push(elAt(el, `Line length ${ch}ch is outside ${minCh}-${maxCh}ch.`));
    }
    return out;
  },
};

const lastCompound = (s: string) =>
  baseSelector(s)
    .split(/[\s>+~]+/)
    .pop() ?? "";

const minBodySize: Check = {
  impl: "min-body-size",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const minPx = numParam(ctx, "minPx", 16);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      const fs = decl(rule, "font-size");
      if (!fs) continue;
      const targets = rule.selectors.map(lastCompound);
      if (
        targets.some((t) => t === "html" || t === ":root") &&
        /^\d*\.?\d+px$/i.test(fs.value.trim())
      ) {
        out.push(
          declAt(
            fs,
            `The root font size is set in px (${fs.value}), which ignores the reader's browser setting.`,
            "Use font-size: 100% on html and rem elsewhere.",
          ),
        );
        continue;
      }
      const px = lengthPx(fs.value);
      if (px !== undefined && px < minPx && targets.some((t) => t === "body" || t === "p")) {
        out.push(
          declAt(
            fs,
            `Body text is ${fmt(px)}px, below ${minPx}px.`,
            "Use 1rem (16px) or more for body text.",
          ),
        );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      if (el.tag !== "p" && el.tag !== "body") continue;
      const px = utils
        .filter((u) => u.variants.length === 0)
        .map((u) => fontSizePx(u.name))
        .find((x) => x !== undefined);
      if (px !== undefined && px < minPx)
        out.push(
          elAt(
            el,
            `Body text is ${px}px, below ${minPx}px.`,
            "Use text-base (16px) or larger for paragraphs.",
          ),
        );
    }
    return out;
  },
};

const typeScale: Check = {
  impl: "type-scale",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const maxDistinct = numParam(ctx, "maxDistinct", 8);
    const scale = ctx.project.tokens?.fontSizesPx ?? [];
    const out: RawFinding[] = [];
    const seen = new Map<number, true>();
    for (const rule of styleRules(ctx)) {
      const fs = decl(rule, "font-size");
      const px = fs ? lengthPx(fs.value) : undefined;
      if (!fs || px === undefined || px === 0) continue;
      if (scale.length > 0) {
        if (!scale.some((s) => Math.abs(s - px) < 0.5))
          out.push(
            declAt(
              fs,
              `Font size ${fmt(px)}px isn't in the type scale.`,
              `Use a size token: ${scale.map(fmt).join(", ")}px.`,
            ),
          );
        continue;
      }
      if (!seen.has(px)) {
        seen.set(px, true);
        if (seen.size === maxDistinct + 1) {
          out.push(
            declAt(
              fs,
              `More than ${maxDistinct} different font sizes in this file.`,
              "Define a type scale (tokens or custom properties) and reuse it.",
            ),
          );
        }
      }
    }
    return out;
  },
};

const GENERIC =
  /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|emoji|math|fangsong|inherit|initial|unset|-apple-system|blinkmacsystemfont)$/i;

const fontFamilies: Check = {
  impl: "font-families",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const max = numParam(ctx, "max", 2);
    const families = new Set<string>();
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      if (rule.selectors[0] === "@font-face") continue;
      const d = decl(rule, "font-family");
      if (!d || /var\(/.test(d.value)) continue;
      const list = splitCommas(d.value).map((f) => f.replace(/^["']|["']$/g, "").trim());
      if (list.some((f) => /monospace/i.test(f))) continue;
      const primary = list.find((f) => !GENERIC.test(f));
      if (!primary) continue;
      const key = primary.toLowerCase();
      if (!families.has(key)) {
        families.add(key);
        if (families.size === max + 1)
          out.push(
            declAt(
              d,
              `A ${max + 1}th typeface ("${primary}") is introduced.`,
              `Keep to ${max} families (a monospace face for code doesn't count).`,
            ),
          );
      }
    }
    return out;
  },
};

const hardcodedColor: Check = {
  impl: "hardcoded-color",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    if (!ctx.project.tokens) return [];
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      if (rule.selectors.every((s) => s === ":root" || s === "html" || s.startsWith("[data-theme")))
        continue;
      for (const d of rule.decls) {
        if (d.prop.startsWith("--") || !hasLiteralColor(d.value)) continue;
        out.push(
          declAt(
            d,
            `Raw colour in ${d.prop} (${d.value}) while the project has colour tokens.`,
            "Use a token, e.g. var(--color-…).",
          ),
        );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      const u = utils.find(
        (x) => arbitraryColor(x, "text") || arbitraryColor(x, "bg") || arbitraryColor(x, "border"),
      );
      if (u)
        out.push(
          elAt(
            el,
            `Raw colour in ${u.name} while the project has colour tokens.`,
            "Use a theme colour backed by a token.",
          ),
        );
    }
    return out;
  },
};

const SPACING_PROPS =
  /^(margin|padding|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/;

const spaceScale: Check = {
  impl: "space-scale",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const scale = ctx.project.tokens?.spacePx ?? [];
    if (scale.length === 0) return [];
    const allowed = new Set([0, 1, ...scale]);
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      for (const d of rule.decls.filter((x) => SPACING_PROPS.test(x.prop))) {
        const off = tokens(d.value)
          .map((t) => [t, lengthPx(t.replace(/^-/, ""))] as const)
          .find(([, px]) => px !== undefined && !allowed.has(px));
        if (off)
          out.push(
            declAt(
              d,
              `${d.prop}: ${off[0]} isn't on the spacing scale.`,
              `Use a spacing token or one of: ${scale.map(fmt).join(", ")}px.`,
            ),
          );
      }
    }
    return out;
  },
};

const gradientText: Check = {
  impl: "gradient-text",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      const clip = decl(rule, "background-clip", "-webkit-background-clip");
      const bg = decl(rule, "background", "background-image");
      if (clip && /\btext\b/i.test(clip.value) && bg && /gradient\(/i.test(bg.value)) {
        out.push(
          declAt(
            clip,
            `Gradient-filled text in ${selectorText(rule)}.`,
            "Use a solid colour with measured contrast, or waive with the reason.",
          ),
        );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      if (utils.some(isBgClipText) && utils.some(isGradientBg))
        out.push(
          elAt(
            el,
            "Gradient-filled text (bg-clip-text with a gradient).",
            "Use a solid text colour, or waive with the reason.",
          ),
        );
    }
    return out;
  },
};

/** Zero-offset, blurred, coloured shadow parts in a box-shadow or text-shadow value. */
function glow(value: string): boolean {
  return splitCommas(value).some((part) => {
    if (/\binset\b/.test(part)) return false;
    const lengths = tokens(part)
      .map((t) => lengthPx(t))
      .filter((x): x is number => x !== undefined);
    const color = findColors(part)[0]?.color;
    const [x = 1, y = 1, blur = 0] = lengths;
    return x === 0 && y === 0 && blur >= 4 && color !== undefined && chroma(color) > 0.2;
  });
}

const decorativeGlow: Check = {
  impl: "decorative-glow",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const out: RawFinding[] = [];
    for (const rule of styleRules(ctx)) {
      if (rule.selectors.some((s) => hasPseudo(s, "focus") || hasPseudo(s, "focus-visible")))
        continue;
      for (const d of rule.decls.filter(
        (x) => x.prop === "box-shadow" || x.prop === "text-shadow",
      )) {
        if (glow(d.value))
          out.push(
            declAt(
              d,
              `Coloured glow (${d.prop}) in ${selectorText(rule)}.`,
              "Use an offset neutral shadow for depth, or a ring only for focus.",
            ),
          );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      const u = utils.find((x) => x.variants.length === 0 && glow(arbitraryShadow(x) ?? ""));
      if (u) out.push(elAt(el, `Coloured glow (${u.name}).`));
    }
    return out;
  },
};

const interactiveStates: Check = {
  impl: "interactive-states",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    const rules = styleRules(ctx);
    const focusBases = new Set(
      rules.flatMap((r) =>
        r.selectors
          .filter(
            (s) =>
              hasPseudo(s, "focus-visible") ||
              hasPseudo(s, "focus") ||
              hasPseudo(s, "focus-within"),
          )
          .map(baseSelector),
      ),
    );
    const out: RawFinding[] = [];
    const reported = new Set<string>();
    for (const r of rules) {
      for (const s of r.selectors.filter((x) => hasPseudo(x, "hover"))) {
        const base = baseSelector(s);
        if (focusBases.has(base) || reported.has(base)) continue;
        reported.add(base);
        out.push(
          ruleAt(
            r,
            `${base} has a hover style but no focus-visible style.`,
            `Add ${base}:focus-visible with the same or a clearer change.`,
          ),
        );
      }
    }
    for (const { el, utils } of classed(ctx)) {
      const hover = utils.some((u) => u.variants.includes("hover"));
      const focus = utils.some((u) => u.variants.some((v) => v.startsWith("focus")));
      if (hover && !focus && ["a", "button", "Link", "summary"].includes(el.tag)) {
        out.push(
          elAt(
            el,
            "Hover style without a focus-visible style.",
            "Add focus-visible: variants that match the hover change.",
          ),
        );
      }
    }
    return out;
  },
};

const fontDisplay: Check = {
  impl: "font-display",
  langs: ["css", "html", "jsx"],
  run(ctx) {
    return ctx.file.rules
      .filter((r) => r.selectors[0] === "@font-face")
      .filter(
        (r) => !/^(swap|optional|fallback)$/i.test(decl(r, "font-display")?.value.trim() ?? ""),
      )
      .map((r) =>
        ruleAt(
          r,
          "@font-face has no font-display: swap or optional.",
          "Add font-display: swap; (or optional for non-essential fonts).",
        ),
      );
  },
};

export const cssChecks: Check[] = [
  contrastText,
  contrastUi,
  focusVisible,
  targetSize,
  reducedMotion,
  infiniteAnimation,
  durationRange,
  lineLength,
  minBodySize,
  typeScale,
  fontFamilies,
  hardcodedColor,
  spaceScale,
  gradientText,
  decorativeGlow,
  interactiveStates,
  fontDisplay,
];
