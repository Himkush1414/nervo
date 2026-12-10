/**
 * Minimal glob matching for include/exclude lists: "**" spans folders,
 * "*" stays inside one folder, "?" is one character, and {a,b} picks one.
 * Patterns and paths use forward slashes and are project-relative.
 */
export declare function globToRegExp(pattern: string): RegExp;
export declare function matchesAny(path: string, patterns: string[]): boolean;
