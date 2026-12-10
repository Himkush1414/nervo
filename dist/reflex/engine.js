import { errorMessage } from "../core/errors.js";
import { MODES, ruleAppliesTo, } from "../memory/schema.js";
import { fileComments, parseFile } from "./parse.js";
import { checks as defaultChecks } from "./registry.js";
import { applyWaivers, fileMode, parseWaivers } from "./waivers.js";
/** The severity a rule runs at after config overrides. Floor never changes. */
function effectiveSeverity(rule, config) {
    const override = config.rules[rule.id];
    if (!override || rule.severity === "floor")
        return rule.severity;
    return override;
}
/** Lints one file's text. Pure apart from the catalog: no disk access. */
export function lintSource(path, text, lang, opts) {
    const registry = opts.checks ?? defaultChecks;
    const file = parseFile(path, text, lang);
    const comments = fileComments(file);
    const modeOverride = fileMode(comments);
    const mode = modeOverride && MODES.includes(modeOverride)
        ? modeOverride
        : opts.config.mode;
    const findings = [];
    const notes = [];
    const severities = new Map();
    for (const rule of opts.catalog.rules) {
        severities.set(rule.id, rule.severity);
        if (rule.check.kind !== "static")
            continue;
        if (opts.only && !opts.only.includes(rule.id))
            continue;
        if (!ruleAppliesTo(rule, mode))
            continue;
        const severity = effectiveSeverity(rule, opts.config);
        if (severity === "off")
            continue;
        const check = registry.get(rule.check.impl);
        if (!check?.langs.includes(lang))
            continue;
        try {
            for (const raw of check.run({
                file,
                params: rule.check.params,
                project: { ...opts.project, mode },
            })) {
                findings.push({ ruleId: rule.id, severity, file: path, ...raw });
            }
        }
        catch (e) {
            notes.push(`check ${check.impl} failed on this file: ${errorMessage(e)}`);
        }
    }
    const waivers = parseWaivers(text, comments, (offset) => file.index.at(offset).line);
    const applied = applyWaivers(findings, waivers, (id) => severities.get(id));
    applied.findings.sort((a, b) => a.line - b.line || a.col - b.col || a.ruleId.localeCompare(b.ruleId));
    return { file: path, findings: applied.findings, notes: [...notes, ...applied.notes] };
}
/** Adds up findings; waived findings are counted apart and never fail anything. */
export function totals(results) {
    const t = { files: results.length, floor: 0, reflex: 0, polish: 0, waived: 0 };
    for (const r of results) {
        for (const f of r.findings) {
            if (f.waived)
                t.waived++;
            else
                t[f.severity]++;
        }
    }
    return t;
}
//# sourceMappingURL=engine.js.map