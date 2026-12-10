import type { TokenInfo } from "./types.js";
/** Colour spaces allowed by the DTCG 2025.10 Color module. */
export declare const DTCG_COLOR_SPACES: readonly ["srgb", "srgb-linear", "hsl", "hwb", "lab", "lch", "oklab", "oklch", "display-p3", "a98-rgb", "prophoto-rgb", "rec2020", "xyz-d65", "xyz-d50"];
export interface TokenIssue {
    /** Dotted path of the token or group, e.g. "color.brand". */
    path: string;
    /** The JSON key to point at in the file. */
    key: string;
    message: string;
    fixHint?: string;
}
/** Validates a parsed tokens file against the DTCG 2025.10 rules Nervo knows. */
export declare function validateDtcg(json: unknown): TokenIssue[];
/** Extracts the facts checks need. Lenient: works on imperfect files too. */
export declare function tokenInfo(json: unknown): TokenInfo;
