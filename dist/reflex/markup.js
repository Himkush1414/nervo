import { LineIndex } from "./position.js";
const VOID = new Set([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
]);
const RAW = new Set(["script", "style", "textarea", "title"]);
/** Tries to read a tag at `i` (pointing at "<"). Returns undefined if it isn't one. */
function readTag(ctx, i) {
    const { text } = ctx;
    let k = i + 1;
    const closing = text[k] === "/";
    if (closing)
        k++;
    const nameMatch = /^[A-Za-z][A-Za-z0-9.:-]*/.exec(text.slice(k, k + 64));
    const name = nameMatch ? nameMatch[0] : "";
    if (!name && !(ctx.jsx && text[k] === ">"))
        return undefined;
    k += name.length;
    const attrs = new Map();
    for (;;) {
        while (k < text.length && /\s/.test(text[k] ?? ""))
            k++;
        const c = text[k];
        if (c === undefined)
            return undefined;
        if (c === ">")
            return { closing, name, attrs, end: k + 1, selfClosing: false };
        if (c === "/" && text[k + 1] === ">")
            return { closing, name, attrs, end: k + 2, selfClosing: true };
        if (closing)
            return undefined;
        if (ctx.jsx && c === "{") {
            // {...spread}
            const close = matchBrace(text, k);
            if (close === -1)
                return undefined;
            k = close + 1;
            continue;
        }
        const an = /^[A-Za-z_:@][\w:.@-]*/.exec(text.slice(k, k + 128));
        if (!an)
            return undefined;
        const attrName = an[0];
        const pos = ctx.index.at(k);
        k += attrName.length;
        while (/\s/.test(text[k] ?? ""))
            k++;
        let value;
        let dynamic = false;
        if (text[k] === "=") {
            k++;
            while (/\s/.test(text[k] ?? ""))
                k++;
            const q = text[k];
            if (q === '"' || q === "'") {
                const close = text.indexOf(q, k + 1);
                if (close === -1)
                    return undefined;
                value = text.slice(k + 1, close);
                k = close + 1;
            }
            else if (ctx.jsx && q === "{") {
                const close = matchBrace(text, k);
                if (close === -1)
                    return undefined;
                const expr = text.slice(k + 1, close).trim();
                const lit = /^(["'`])([^"'`$]*)\1$/.exec(expr);
                if (lit)
                    value = lit[2];
                else
                    dynamic = true;
                k = close + 1;
            }
            else {
                const m = /^[^\s>]+/.exec(text.slice(k));
                if (!m)
                    return undefined;
                value = m[0];
                k += m[0].length;
            }
        }
        const key = ctx.jsx && attrName === "className"
            ? "class"
            : ctx.jsx && attrName === "htmlFor"
                ? "for"
                : attrName.toLowerCase();
        attrs.set(key, { value, dynamic, line: pos.line, col: pos.col });
    }
}
/** Index of the "}" matching the "{" at `i`, skipping strings and nested braces. */
function matchBrace(text, i) {
    let depth = 0;
    for (let k = i; k < text.length; k++) {
        const c = text[k];
        if (c === '"' || c === "'" || c === "`") {
            k = skipString(text, k);
            continue;
        }
        if (c === "{")
            depth++;
        else if (c === "}") {
            depth--;
            if (depth === 0)
                return k;
        }
    }
    return -1;
}
function skipString(text, i) {
    const q = text[i];
    for (let k = i + 1; k < text.length; k++) {
        if (text[k] === "\\")
            k++;
        else if (text[k] === q)
            return k;
        else if (q !== "`" && text[k] === "\n")
            return k;
    }
    return text.length;
}
/** Could a "<" at `i` start JSX? Looks at the previous meaningful character. */
function jsxCanStart(text, i) {
    let k = i - 1;
    while (k >= 0 && /\s/.test(text[k] ?? ""))
        k--;
    if (k < 0)
        return true;
    if ("(,=?:&|{[>;".includes(text[k] ?? ""))
        return true;
    return /\b(return|yield|default)$/.test(text.slice(Math.max(0, k - 7), k + 1));
}
/**
 * Tokenizes HTML or JSX/TSX into a flat element list with parent links,
 * comments and text. Lenient by design: malformed markup gives partial
 * results, never an exception.
 */
export function parseMarkup(text, opts) {
    const ctx = { text, index: new LineIndex(text), jsx: opts.jsx };
    const doc = { elements: [], comments: [], styles: [], texts: [] };
    const stack = [];
    /** Brace depth inside JSX children; > 0 means we're in a JS expression. */
    const braces = [];
    let textStart = -1;
    const inChildren = () => opts.jsx ? stack.length > 0 && (braces[braces.length - 1] ?? 0) === 0 : true;
    const flushText = (end) => {
        if (textStart === -1)
            return;
        const raw = text.slice(textStart, end);
        const t = raw.replace(/\s+/g, " ").trim();
        if (t) {
            const lead = raw.length - raw.trimStart().length;
            doc.texts.push({
                text: t,
                line: ctx.index.at(textStart + lead).line,
                offset: textStart + lead,
            });
            for (const idx of stack) {
                const el = doc.elements[idx];
                if (el)
                    el.text = el.text ? `${el.text} ${t}` : t;
            }
        }
        textStart = -1;
    };
    const addComment = (from, to, body) => {
        doc.comments.push({
            text: body,
            line: ctx.index.at(from).line,
            endLine: ctx.index.at(Math.max(from, to - 1)).line,
            end: to,
        });
    };
    let i = 0;
    while (i < text.length) {
        const c = text[i];
        const children = inChildren();
        if (!opts.jsx && text.startsWith("<!--", i)) {
            flushText(i);
            const close = text.indexOf("-->", i + 4);
            const end = close === -1 ? text.length : close + 3;
            addComment(i, end, text.slice(i + 4, close === -1 ? text.length : close));
            i = end;
            continue;
        }
        if (!children) {
            // JavaScript context: skip strings and comments.
            if (c === '"' || c === "'" || c === "`") {
                i = skipString(text, i) + 1;
                continue;
            }
            if (c === "/" && text[i + 1] === "/") {
                const nl = text.indexOf("\n", i);
                const end = nl === -1 ? text.length : nl;
                addComment(i, end, text.slice(i + 2, end));
                i = end;
                continue;
            }
            if (c === "/" && text[i + 1] === "*") {
                const close = text.indexOf("*/", i + 2);
                const end = close === -1 ? text.length : close + 2;
                addComment(i, end, text.slice(i + 2, close === -1 ? text.length : close));
                i = end;
                continue;
            }
            if (opts.jsx && stack.length > 0 && c === "{")
                braces[braces.length - 1] = (braces[braces.length - 1] ?? 0) + 1;
            if (opts.jsx && stack.length > 0 && c === "}") {
                braces[braces.length - 1] = (braces[braces.length - 1] ?? 1) - 1;
                i++;
                continue;
            }
        }
        else if (opts.jsx && c === "{") {
            flushText(i);
            braces[braces.length - 1] = (braces[braces.length - 1] ?? 0) + 1;
            i++;
            continue;
        }
        if (c === "<" && (children || (opts.jsx && jsxCanStart(text, i)))) {
            const tag = readTag(ctx, i);
            if (tag) {
                flushText(i);
                const isHtmlTag = !opts.jsx || /^[a-z]/.test(tag.name);
                const name = isHtmlTag ? tag.name.toLowerCase() : tag.name;
                if (tag.closing) {
                    const at = [...stack].reverse().findIndex((idx) => doc.elements[idx]?.tag === name);
                    if (at !== -1) {
                        const removed = stack.splice(stack.length - 1 - at);
                        braces.splice(braces.length - removed.length);
                    }
                }
                else {
                    const pos = ctx.index.at(i);
                    const el = {
                        tag: name,
                        attrs: tag.attrs,
                        line: pos.line,
                        col: pos.col,
                        start: i,
                        openEnd: tag.end,
                        parent: stack[stack.length - 1] ?? -1,
                        index: doc.elements.length,
                        selfClosing: tag.selfClosing,
                        text: "",
                    };
                    doc.elements.push(el);
                    const isVoid = !opts.jsx && VOID.has(name);
                    if (!tag.selfClosing && !isVoid) {
                        if (!opts.jsx && RAW.has(name)) {
                            const close = text.toLowerCase().indexOf(`</${name}`, tag.end);
                            const end = close === -1 ? text.length : close;
                            if (name === "style")
                                doc.styles.push({ start: tag.end, end });
                            if (name === "title" || name === "textarea") {
                                const t = text.slice(tag.end, end).replace(/\s+/g, " ").trim();
                                el.text = t;
                            }
                            const gt = text.indexOf(">", end);
                            i = gt === -1 ? text.length : gt + 1;
                            continue;
                        }
                        stack.push(el.index);
                        braces.push(0);
                    }
                }
                i = tag.end;
                continue;
            }
        }
        if (inChildren() &&
            textStart === -1 &&
            !/\s/.test(c ?? "") &&
            !(opts.jsx && stack.length === 0))
            textStart = i;
        i++;
    }
    flushText(text.length);
    return doc;
}
/** Class names of an element (static part only). */
export function classList(el) {
    const v = el.attrs.get("class")?.value;
    return v ? v.split(/\s+/).filter(Boolean) : [];
}
/** True when the element has the attribute at all (static, boolean or dynamic). */
export function hasAttr(el, name) {
    return el.attrs.has(name);
}
//# sourceMappingURL=markup.js.map