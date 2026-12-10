/**
 * Minimal glob matching for include/exclude lists: "**" spans folders,
 * "*" stays inside one folder, "?" is one character, and {a,b} picks one.
 * Patterns and paths use forward slashes and are project-relative.
 */
export function globToRegExp(pattern) {
    let re = "";
    let i = 0;
    while (i < pattern.length) {
        const c = pattern[i];
        if (c === "*" && pattern[i + 1] === "*") {
            // "**/" matches zero or more folders; a trailing "**" matches everything below.
            if (pattern[i + 2] === "/") {
                re += "(?:.*/)?";
                i += 3;
            }
            else {
                re += ".*";
                i += 2;
            }
        }
        else if (c === "*") {
            re += "[^/]*";
            i++;
        }
        else if (c === "?") {
            re += "[^/]";
            i++;
        }
        else if (c === "{") {
            const close = pattern.indexOf("}", i);
            if (close === -1) {
                re += "\\{";
                i++;
            }
            else {
                re += `(?:${pattern
                    .slice(i + 1, close)
                    .split(",")
                    .map((p) => p.replace(/[.+^$()|[\]\\]/g, "\\$&"))
                    .join("|")})`;
                i = close + 1;
            }
        }
        else {
            re += c.replace(/[.+^$()|[\]\\]/g, "\\$&");
            i++;
        }
    }
    return new RegExp(`^${re}$`);
}
export function matchesAny(path, patterns) {
    return patterns.some((p) => globToRegExp(p).test(path));
}
//# sourceMappingURL=glob.js.map