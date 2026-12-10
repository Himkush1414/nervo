/** Number param with a default, for check implementations. */
export function numParam(ctx, key, fallback) {
    const v = ctx.params[key];
    return typeof v === "number" ? v : fallback;
}
//# sourceMappingURL=types.js.map