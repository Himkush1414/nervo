import type { Lang, ParsedFile } from "./types.js";
/** Picks the language from the file name. Returns undefined for files Nervo doesn't lint. */
export declare function detectLang(path: string): Lang | undefined;
/** Parses a file once for all checks. */
export declare function parseFile(path: string, text: string, lang: Lang): ParsedFile;
/** Every comment in the file, for waivers and mode overrides. */
export declare function fileComments(file: ParsedFile): {
    text: string;
    line: number;
    end: number;
}[];
