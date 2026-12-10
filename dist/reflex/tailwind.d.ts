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
export declare function parseUtility(raw: string): Utility;
/** Converts an arbitrary value like "13px" or "0.8rem" to px. */
export declare function cssLengthPx(value: string, rootPx?: number): number | undefined;
/** Font size in px for text-* utilities (theme or arbitrary), else undefined. */
export declare function fontSizePx(name: string): number | undefined;
/** Width/height in px for w-, h-, size-, min-w-, min-h- utilities. */
export declare function boxSizePx(name: string): {
    axis: "w" | "h" | "both";
    min: boolean;
    px: number;
} | undefined;
/** Padding in px for p-, px-, py-, pt-… utilities. */
export declare function paddingPx(name: string): number | undefined;
export declare const isOutlineRemoval: (u: Utility) => boolean;
/** A focus style that replaces a removed outline: ring, outline, shadow or border under focus/focus-visible. */
export declare function isFocusReplacement(u: Utility): boolean;
/** Endless decorative animations. animate-spin is left out: it usually means "loading". */
export declare const isDecorativeInfinite: (u: Utility) => boolean;
export declare const isAnimation: (u: Utility) => boolean;
export declare const hasMotionReduce: (utilities: Utility[]) => boolean;
export declare const setsAspectRatio: (u: Utility) => boolean;
/** max-w-* in ch (prose is 65ch), else undefined. */
export declare function maxWidthCh(name: string): number | undefined;
export declare const isGradientBg: (u: Utility) => boolean;
export declare const isBgClipText: (u: Utility) => boolean;
/** Arbitrary shadow with zero offsets, e.g. shadow-[0_0_30px_#a855f7]. */
export declare function arbitraryShadow(u: Utility): string | undefined;
/** Arbitrary colour for text-[…] or bg-[…], e.g. text-[#aaa]. */
export declare function arbitraryColor(u: Utility, prefix: "text" | "bg" | "border"): string | undefined;
export declare function utilities(classes: string[]): Utility[];
