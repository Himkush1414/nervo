export interface MarkupAttr {
    /** Static value, or undefined for boolean attributes and dynamic JSX expressions. */
    value: string | undefined;
    dynamic: boolean;
    line: number;
    col: number;
}
export interface MarkupElement {
    /** Lowercase for HTML elements; JSX components keep their case (e.g. "Image"). */
    tag: string;
    attrs: Map<string, MarkupAttr>;
    line: number;
    col: number;
    /** Offset of "<" and just after the opening tag's ">". */
    start: number;
    openEnd: number;
    parent: number;
    index: number;
    selfClosing: boolean;
    /** All text inside the element, whitespace collapsed (filled when it closes). */
    text: string;
}
export interface MarkupComment {
    text: string;
    line: number;
    endLine: number;
    end: number;
}
export interface MarkupDoc {
    elements: MarkupElement[];
    comments: MarkupComment[];
    /** Content ranges of <style> blocks (HTML mode). */
    styles: {
        start: number;
        end: number;
    }[];
    /** Text outside tags with its line, for content heuristics. */
    texts: {
        text: string;
        line: number;
        offset: number;
    }[];
}
/**
 * Tokenizes HTML or JSX/TSX into a flat element list with parent links,
 * comments and text. Lenient by design: malformed markup gives partial
 * results, never an exception.
 */
export declare function parseMarkup(text: string, opts: {
    jsx: boolean;
}): MarkupDoc;
/** Class names of an element (static part only). */
export declare function classList(el: MarkupElement): string[];
/** True when the element has the attribute at all (static, boolean or dynamic). */
export declare function hasAttr(el: MarkupElement, name: string): boolean;
