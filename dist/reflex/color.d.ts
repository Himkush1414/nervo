/** An sRGB colour with channels from 0 to 1. */
export interface Rgba {
    r: number;
    g: number;
    b: number;
    a: number;
}
/** Parses one CSS colour value. Returns undefined for anything it can't evaluate (var(), currentColor…). */
export declare function parseColor(value: string): Rgba | undefined;
/** Finds every evaluable colour in a value such as "1px solid #e5e5e5". */
export declare function findColors(value: string): {
    text: string;
    color: Rgba;
}[];
/** True when the value contains a literal colour (hex or colour function). Named keywords don't count. */
export declare function hasLiteralColor(value: string): boolean;
/**
 * WCAG 2.x contrast ratio. A translucent foreground is blended over the
 * background first. Returns undefined when the background isn't opaque,
 * because the real colour behind it is unknown.
 */
export declare function contrastRatio(fg: Rgba, bg: Rgba): number | undefined;
/** Saturation-like measure (0 grey … 1 vivid), for telling coloured glows from neutral shadows. */
export declare function chroma({ r, g, b }: Rgba): number;
export declare function toHex({ r, g, b }: Rgba): string;
