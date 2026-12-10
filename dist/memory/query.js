import { ruleAppliesTo, } from "./schema.js";
const SEVERITY_ORDER = { floor: 0, reflex: 1, polish: 2 };
function words(text) {
    return text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 1);
}
/**
 * Scores a document against query words: an id hit counts most, then title,
 * then body text. Simple and predictable on purpose; the catalog is small.
 */
function score(query, fields) {
    if (query.length === 0)
        return 1;
    const id = fields.id.toLowerCase();
    const title = fields.title.toLowerCase();
    const body = fields.body.toLowerCase();
    let total = 0;
    for (const w of query) {
        if (id.includes(w))
            total += 5;
        if (title.includes(w))
            total += 3;
        if (body.includes(w))
            total += 1;
    }
    return total;
}
function ruleBody(r) {
    const judge = "judge" in r.check && r.check.judge ? r.check.judge.join(" ") : "";
    return [r.why, ...r.do, ...r.dont, judge, r.area].join(" ");
}
/** Searches rules by filters and text. Results are ordered by score, then severity, then id. */
export function searchRules(catalog, q = {}) {
    const terms = words(q.text ?? "");
    const results = [];
    for (const rule of catalog.rules) {
        if (q.area && rule.area !== q.area)
            continue;
        if (q.severity && rule.severity !== q.severity)
            continue;
        if (q.mode && !ruleAppliesTo(rule, q.mode))
            continue;
        const s = score(terms, { id: rule.id, title: rule.title, body: ruleBody(rule) });
        if (s > 0)
            results.push({ item: rule, score: s });
    }
    results.sort((a, b) => b.score - a.score ||
        SEVERITY_ORDER[a.item.severity] - SEVERITY_ORDER[b.item.severity] ||
        a.item.id.localeCompare(b.item.id));
    return results.slice(0, q.limit ?? results.length);
}
export function getRule(catalog, id) {
    return catalog.rules.find((r) => r.id === id);
}
export function searchPatterns(catalog, q = {}) {
    const terms = words(q.text ?? "");
    const results = [];
    for (const p of catalog.patterns) {
        if (q.mode && !ruleAppliesTo(p, q.mode))
            continue;
        const body = [p.problem, p.solution, ...p.structure, ...p.avoid].join(" ");
        const s = score(terms, { id: p.id, title: p.title, body });
        if (s > 0)
            results.push({ item: p, score: s });
    }
    results.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
    return results.slice(0, q.limit ?? results.length);
}
export function getPattern(catalog, id) {
    return catalog.patterns.find((p) => p.id === id);
}
/** Suggests close ids for a typo, e.g. "a11y-img-alts" → "a11y-img-alt". */
export function suggestIds(ids, wanted, max = 3) {
    const dist = (a, b) => {
        const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
        for (let i = 1; i <= a.length; i++) {
            let prev = dp[0] ?? 0;
            dp[0] = i;
            for (let j = 1; j <= b.length; j++) {
                const tmp = dp[j] ?? 0;
                dp[j] = Math.min((dp[j] ?? 0) + 1, (dp[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
                prev = tmp;
            }
        }
        return dp[b.length] ?? 0;
    };
    return ids
        .map((id) => ({ id, d: dist(id, wanted) }))
        .filter((x) => x.d <= Math.max(3, Math.floor(wanted.length / 3)))
        .sort((a, b) => a.d - b.d || a.id.localeCompare(b.id))
        .slice(0, max)
        .map((x) => x.id);
}
//# sourceMappingURL=query.js.map