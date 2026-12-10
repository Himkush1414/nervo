export const ORGANS = [
    {
        id: "cortex",
        biology: "Cortex",
        label: "Claude Code",
        purpose: "Thinks and writes the code. Nervo doesn't replace it; it gives it senses, memory and reflexes.",
        x: 500,
        y: 92,
    },
    {
        id: "memory.catalog",
        biology: "Memory",
        label: "Rules and patterns",
        purpose: "The design rule catalog and UI patterns that the skill, MCP tools and linter read.",
        x: 680,
        y: 150,
    },
    {
        id: "thalamus.mcp",
        biology: "Thalamus",
        label: "MCP server",
        purpose: "Relays Claude Code's questions to memory and the linter through MCP tools.",
        x: 500,
        y: 215,
    },
    {
        id: "sense.cc-hooks",
        biology: "Touch",
        label: "Claude Code hooks",
        purpose: "Feels every file Claude Code writes, at session start and when it tries to stop.",
        x: 270,
        y: 300,
    },
    {
        id: "reflex.linter",
        biology: "Reflexes",
        label: "Linter",
        purpose: "Checks UI files against the static rules in milliseconds, without asking the cortex.",
        x: 500,
        y: 370,
    },
    {
        id: "motor.init",
        biology: "Motor",
        label: "Project setup",
        purpose: "nervo init: writes config, tokens, DESIGN.md and PRODUCT.md, never overwriting.",
        x: 730,
        y: 300,
    },
    {
        id: "motor.scaffold",
        biology: "Motor",
        label: "Scaffolder",
        purpose: "nervo new: creates projects that pass the floor rules from the first line.",
        x: 770,
        y: 420,
    },
    {
        id: "core.cli",
        biology: "Voice",
        label: "nervo CLI",
        purpose: "Commands you run yourself: lint, rules, init, new, doctor, view.",
        x: 500,
        y: 540,
    },
];
const edge = (from, to, direction, nerves) => ({
    id: `${from}>${to}`,
    from,
    to,
    direction,
    nerves,
});
export const EDGES = [
    edge("cortex", "sense.cc-hooks", "afferent", ["cc.session.start", "cc.file.written", "cc.stop"]),
    edge("cortex", "thalamus.mcp", "afferent", ["mcp.call"]),
    edge("thalamus.mcp", "memory.catalog", "internal", ["mcp.call"]),
    edge("sense.cc-hooks", "reflex.linter", "afferent", ["lint.request"]),
    edge("thalamus.mcp", "reflex.linter", "afferent", ["lint.request"]),
    edge("core.cli", "reflex.linter", "afferent", ["lint.request"]),
    edge("reflex.linter", "sense.cc-hooks", "efferent", ["lint.finding", "lint.summary"]),
    edge("reflex.linter", "thalamus.mcp", "efferent", ["lint.finding", "lint.summary"]),
    edge("reflex.linter", "core.cli", "efferent", ["lint.finding", "lint.summary"]),
    edge("core.cli", "motor.init", "efferent", ["init.done"]),
    edge("core.cli", "motor.scaffold", "efferent", ["scaffold.done"]),
];
const TRIGGER_ORGAN = {
    hook: "sense.cc-hooks",
    mcp: "thalamus.mcp",
    cli: "core.cli",
    watch: "core.cli",
};
const MEMORY_TOOLS = new Set(["rules_search", "rule_get", "patterns_search", "pattern_get"]);
function summarize(s) {
    const p = (s.payload ?? {});
    switch (s.nerve) {
        case "cc.file.written":
            return `${String(p.tool)} ${String(p.path)}`;
        case "lint.request":
            return `${p.files?.length ?? 0} file(s), from ${String(p.trigger)}`;
        case "lint.finding":
            return `${String(p.severity)} ${String(p.ruleId)} in ${String(p.file)}${p.line ? `:${String(p.line)}` : ""}`;
        case "lint.summary": {
            const c = (p.counts ?? {});
            return `${c.floor ?? 0} floor, ${c.reflex ?? 0} reflex, ${c.polish ?? 0} polish in ${String(p.files)} file(s)`;
        }
        case "mcp.call":
            return `${String(p.tool)} ${p.ok ? "ok" : "failed"} (${String(p.durationMs)} ms)`;
        case "pain.error":
            return `${String(p.code)}: ${String(p.message).slice(0, 120)}`;
        case "init.done":
            return `created ${p.created?.length ?? 0}, kept ${p.skipped?.length ?? 0}`;
        case "scaffold.done":
            return `${String(p.template)}, ${p.files?.length ?? 0} files`;
        default:
            return "";
    }
}
/**
 * Works out where a signal travels on the map. Lint findings and summaries go
 * back to whoever asked, which is known from the lint.request with the same
 * trace id, so the caller keeps `triggers` (trace id → organ) between calls.
 */
export class SignalRouter {
    #triggers = new Map();
    route(s) {
        const p = (s.payload ?? {});
        let organ = s.source;
        let edges = [];
        switch (s.nerve) {
            case "cc.session.start":
            case "cc.file.written":
            case "cc.stop":
                edges = ["cortex>sense.cc-hooks"];
                organ = "sense.cc-hooks";
                break;
            case "mcp.call":
                edges = MEMORY_TOOLS.has(String(p.tool))
                    ? ["cortex>thalamus.mcp", "thalamus.mcp>memory.catalog"]
                    : ["cortex>thalamus.mcp"];
                organ = "thalamus.mcp";
                break;
            case "lint.request": {
                const from = TRIGGER_ORGAN[String(p.trigger)] ?? "core.cli";
                this.#triggers.set(s.traceId, from);
                if (this.#triggers.size > 500) {
                    const oldest = this.#triggers.keys().next().value;
                    if (oldest !== undefined)
                        this.#triggers.delete(oldest);
                }
                edges = [`${from}>reflex.linter`];
                organ = "reflex.linter";
                break;
            }
            case "lint.finding":
            case "lint.summary":
                edges = [`reflex.linter>${this.#triggers.get(s.traceId) ?? "core.cli"}`];
                organ = "reflex.linter";
                break;
            case "init.done":
                edges = ["core.cli>motor.init"];
                organ = "motor.init";
                break;
            case "scaffold.done":
                edges = ["core.cli>motor.scaffold"];
                organ = "motor.scaffold";
                break;
            case "pain.error":
            case "health.beat":
            case "organ.lifecycle":
                organ = typeof p.organ === "string" ? p.organ : s.source;
                break;
        }
        return {
            id: s.id,
            ts: s.ts,
            nerve: s.nerve,
            source: s.source,
            traceId: s.traceId,
            organ,
            edges,
            summary: summarize(s),
            payload: s.payload,
        };
    }
}
export function bodymap() {
    return { viewBox: [0, 0, 1000, 720], organs: ORGANS, edges: EDGES };
}
//# sourceMappingURL=bodymap.js.map