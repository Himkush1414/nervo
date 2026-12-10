import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { NervoError } from "../core/errors.js";
import { projectBus } from "../core/project-bus.js";
import { getPattern, getRule, searchPatterns, searchRules, suggestIds } from "../memory/query.js";
import { AREAS, MODES, SEVERITIES } from "../memory/schema.js";
import { discoverFiles, loadProject } from "../reflex/project.js";
import { runLint } from "../reflex/run.js";
import { validateDtcg } from "../reflex/tokens.js";
import { tool } from "./server.js";
const MAX_FINDINGS = 100;
const MAX_TOKENS_BYTES = 20_000;
const firstSentence = (text) => {
    const flat = text.replace(/\s+/g, " ").trim();
    const end = flat.search(/[.!?](\s|$)/);
    return end === -1 ? flat : flat.slice(0, end + 1);
};
function ruleSummary(r) {
    return {
        id: r.id,
        title: r.title,
        severity: r.severity,
        area: r.area,
        modes: r.modes,
        why: firstSentence(r.why),
    };
}
function notFound(kind, id, ids) {
    const close = suggestIds(ids, id);
    throw new NervoError("INVALID_PAYLOAD", `No ${kind} "${id}".${close.length > 0 ? ` Did you mean: ${close.join(", ")}?` : ""}`);
}
export function createTools(ctx) {
    const { catalog } = ctx;
    const limit = z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("Most results to return (default 10).");
    const mode = z.enum(MODES).optional().describe("Only items that apply to this mode.");
    return [
        tool({
            name: "rules_search",
            title: "Search design rules",
            description: "Find Nervo design rules by words and filters. Returns id, title, severity, area, modes and why for each. Use before building or reviewing UI, then rule_get for details.",
            input: z.object({
                text: z
                    .string()
                    .max(200)
                    .optional()
                    .describe('Words to match, e.g. "contrast" or "form labels".'),
                area: z.enum(AREAS).optional(),
                severity: z
                    .enum(SEVERITIES)
                    .optional()
                    .describe("floor = never break; reflex = waive only with a reason; polish = advice."),
                mode,
                limit,
            }),
            run: ({ limit: n = 10, ...q }) => {
                const hits = searchRules(catalog, q);
                return { total: hits.length, rules: hits.slice(0, n).map((h) => ruleSummary(h.item)) };
            },
        }),
        tool({
            name: "rule_get",
            title: "Get one design rule",
            description: "The full rule: why it matters, do, don't, what to check by eye, sources and examples.",
            input: z.object({ id: z.string().min(1).max(80).describe('Rule id, e.g. "a11y-img-alt".') }),
            run: ({ id }) => {
                const r = getRule(catalog, id) ??
                    notFound("rule", id, catalog.rules.map((x) => x.id));
                const judge = "judge" in r.check ? (r.check.judge ?? []) : [];
                return {
                    id: r.id,
                    title: r.title,
                    area: r.area,
                    severity: r.severity,
                    modes: r.modes,
                    why: r.why.replace(/\s+/g, " ").trim(),
                    do: r.do,
                    dont: r.dont,
                    check: { kind: r.check.kind, byEye: judge },
                    sources: r.sources,
                    ...(r.examples ? { examples: r.examples } : {}),
                };
            },
        }),
        tool({
            name: "patterns_search",
            title: "Search UI patterns",
            description: "Find page and component patterns (hero, pricing, forms, navigation, empty states…) by words and mode.",
            input: z.object({ text: z.string().max(200).optional(), mode, limit }),
            run: ({ limit: n = 10, ...q }) => {
                const hits = searchPatterns(catalog, q);
                return {
                    total: hits.length,
                    patterns: hits.slice(0, n).map(({ item: p }) => ({
                        id: p.id,
                        title: p.title,
                        modes: p.modes,
                        problem: p.problem.replace(/\s+/g, " ").trim(),
                    })),
                };
            },
        }),
        tool({
            name: "pattern_get",
            title: "Get one UI pattern",
            description: "The full pattern: problem, solution, structure, tokens, related rules and what to avoid.",
            input: z.object({ id: z.string().min(1).max(80) }),
            run: ({ id }) => {
                const p = getPattern(catalog, id) ??
                    notFound("pattern", id, catalog.patterns.map((x) => x.id));
                const { inspired_by: _skip, status: _status, ...rest } = p;
                return {
                    ...rest,
                    problem: p.problem.replace(/\s+/g, " ").trim(),
                    solution: p.solution.replace(/\s+/g, " ").trim(),
                };
            },
        }),
        tool({
            name: "lint",
            title: "Check files against the design rules",
            description: "Lint HTML, JSX/TSX, CSS and design.tokens.json in the project. Without paths, lints the project's include list. Returns totals and findings with line, rule, message and fix hint.",
            input: z.object({
                paths: z
                    .array(z.string().min(1))
                    .max(200)
                    .optional()
                    .describe("Files or folders, relative to the project root."),
                rules: z.array(z.string()).max(50).optional().describe("Only these rule ids."),
                mode,
            }),
            run: ({ paths = [], rules, mode: m }) => {
                const loaded = loadProject(ctx.cwd, catalog);
                const project = m
                    ? { ...loaded, config: { ...loaded.config, mode: m }, info: { ...loaded.info, mode: m } }
                    : loaded;
                const unknown = (rules ?? []).filter((id) => !getRule(catalog, id));
                if (unknown.length > 0)
                    throw new NervoError("INVALID_PAYLOAD", `Unknown rule: ${unknown.join(", ")}`);
                const files = discoverFiles(project, paths);
                const bus = projectBus(project.root, "thalamus.mcp");
                const run = runLint({
                    catalog,
                    project,
                    files,
                    bus,
                    trigger: "mcp",
                    ...(rules ? { only: rules } : {}),
                });
                const findings = run.results.flatMap((r) => r.findings);
                return {
                    totals: run.totals,
                    mode: project.config.mode,
                    floorClean: run.totals.floor === 0,
                    findings: findings.slice(0, MAX_FINDINGS).map((f) => ({
                        file: f.file,
                        line: f.line,
                        col: f.col,
                        severity: f.severity,
                        ruleId: f.ruleId,
                        message: f.message,
                        ...(f.fixHint ? { fixHint: f.fixHint } : {}),
                        ...(f.waived ? { waived: f.waived.reason } : {}),
                    })),
                    ...(findings.length > MAX_FINDINGS ? { truncated: findings.length - MAX_FINDINGS } : {}),
                    ...(files.length === 0
                        ? { note: "No files to lint. Pass paths, or set include in nervo.config.json." }
                        : {}),
                };
            },
        }),
        tool({
            name: "tokens_get",
            title: "Get the project's design tokens",
            description: "Reads design.tokens.json (DTCG format): whether it's valid, the colours, spacing and font sizes it defines, and the raw file when small.",
            input: z.object({}),
            run: () => {
                const project = loadProject(ctx.cwd, catalog);
                const path = join(project.root, "design.tokens.json");
                if (!existsSync(path)) {
                    return {
                        exists: false,
                        note: "No design.tokens.json. `nervo init` creates one; until then use CSS variables consistently.",
                    };
                }
                const text = readFileSync(path, "utf8");
                let json;
                try {
                    json = JSON.parse(text);
                }
                catch (e) {
                    return {
                        exists: true,
                        valid: false,
                        problems: [`Not valid JSON: ${e.message}`],
                    };
                }
                const problems = validateDtcg(json).map((i) => `${i.path || "(root)"}: ${i.message}`);
                const small = statSync(path).size <= MAX_TOKENS_BYTES;
                return {
                    exists: true,
                    valid: problems.length === 0,
                    ...(problems.length > 0 ? { problems: problems.slice(0, 30) } : {}),
                    summary: project.info.tokens,
                    ...(small
                        ? { tokens: json }
                        : { note: `File is over ${MAX_TOKENS_BYTES} bytes; read it directly for details.` }),
                };
            },
        }),
    ];
}
//# sourceMappingURL=tools.js.map