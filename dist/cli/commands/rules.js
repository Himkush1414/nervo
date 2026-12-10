import { parseArgs } from "node:util";
import { getRule, searchRules, suggestIds } from "../../memory/query.js";
import { shippedCatalog } from "../../memory/runtime.js";
import { AREAS, MODES, SEVERITIES } from "../../memory/schema.js";
import { EXIT, paint } from "../io.js";
const SEV_STYLE = { floor: "red", reflex: "yellow", polish: "blue" };
function line(io, r) {
    return `${paint(io, SEV_STYLE[r.severity], r.severity.padEnd(6))}  ${r.id.padEnd(30)} ${r.title}`;
}
function oneOf(list, value, flag) {
    if (value === undefined)
        return undefined;
    if (!list.includes(value))
        throw new UsageError(`--${flag} must be one of: ${list.join(", ")}`);
    return value;
}
export class UsageError extends Error {
}
function show(io, rule) {
    io.out(`${paint(io, "bold", rule.title)}`);
    io.out(`${rule.id} · ${rule.severity} · ${rule.area} · modes: ${rule.modes.join(", ")} · check: ${rule.check.kind}`);
    io.out("");
    io.out(rule.why.replace(/\s+/g, " ").trim());
    io.out("");
    for (const d of rule.do)
        io.out(`  ${paint(io, "green", "do")}    ${d}`);
    for (const d of rule.dont)
        io.out(`  ${paint(io, "red", "don't")} ${d}`);
    if ("judge" in rule.check && rule.check.judge) {
        io.out("");
        for (const j of rule.check.judge)
            io.out(`  check  ${j}`);
    }
    if (rule.sources.length > 0) {
        io.out("");
        for (const s of rule.sources)
            io.out(`  ${s.title}: ${s.url}`);
    }
}
export const rulesCommand = {
    name: "rules",
    summary: "List, search and show the design rules",
    usage: `nervo rules                         list every rule
nervo rules search <text> [filters]  search rules by text
nervo rules show <id>                show one rule in full

Filters: --area <area>  --severity floor|reflex|polish  --mode persuade|operate|read|experience
Add --json for machine-readable output.`,
    run(argv, io) {
        const { values, positionals } = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                area: { type: "string" },
                severity: { type: "string" },
                mode: { type: "string" },
                json: { type: "boolean", default: false },
            },
        });
        const catalog = shippedCatalog();
        const [sub, ...rest] = positionals;
        if (sub === "show") {
            const id = rest[0];
            if (!id)
                throw new UsageError("Usage: nervo rules show <id>");
            const rule = getRule(catalog, id);
            if (!rule) {
                const close = suggestIds(catalog.rules.map((r) => r.id), id);
                io.err(`No rule "${id}".${close.length > 0 ? ` Did you mean: ${close.join(", ")}?` : ""}`);
                return EXIT.usage;
            }
            if (values.json)
                io.out(JSON.stringify(rule, null, 2));
            else
                show(io, rule);
            return EXIT.ok;
        }
        if (sub !== undefined && sub !== "search" && sub !== "list") {
            throw new UsageError(`Unknown subcommand "${sub}". Use list, search or show.`);
        }
        const query = {
            ...(sub === "search" && rest.length > 0 ? { text: rest.join(" ") } : {}),
            ...(values.area ? { area: oneOf(AREAS, values.area, "area") } : {}),
            ...(values.severity ? { severity: oneOf(SEVERITIES, values.severity, "severity") } : {}),
            ...(values.mode ? { mode: oneOf(MODES, values.mode, "mode") } : {}),
        };
        const results = searchRules(catalog, query).map((r) => r.item);
        if (values.json) {
            io.out(JSON.stringify(results.map(({ id, title, severity, area, modes }) => ({
                id,
                title,
                severity,
                area,
                modes,
            }))));
            return EXIT.ok;
        }
        if (results.length === 0) {
            io.out("No rules match.");
            return EXIT.ok;
        }
        for (const r of results)
            io.out(line(io, r));
        io.out(paint(io, "gray", `\n${results.length} rule(s). Show one with: nervo rules show <id>`));
        return EXIT.ok;
    },
};
//# sourceMappingURL=rules.js.map