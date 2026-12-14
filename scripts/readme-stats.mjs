// Real numbers and graphs for docs/OVERVIEW.md, from this repository's own data:
// the rule catalog, git history, a lint timing run on real files, the package
// contents and the viewer's Brain Core catalogue. Nothing here is typed in by hand.
//
//   npm run build && node scripts/readme-stats.mjs            (all, runs the test suite once)
//   node scripts/readme-stats.mjs --skip-tests                 (keeps the last test count)
//
// Writes docs/assets/stats.json, docs/assets/graph-*.svg (light and dark), and the
// parts of docs/OVERVIEW.md between <!-- stats:start --> / <!-- stats:end --> and
// <!-- nodes:start --> / <!-- nodes:end -->.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..");
const assets = join(root, "docs", "assets");
const dist = (p) => pathToFileURL(join(root, "dist", p)).href;
if (!existsSync(join(root, "dist", "memory", "runtime.js")))
  throw new Error("Run npm run build first.");

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const fmt = (n) => n.toLocaleString("en-US");
const previous = existsSync(join(assets, "stats.json"))
  ? JSON.parse(readFileSync(join(assets, "stats.json"), "utf8"))
  : {};

// ---------- catalog ----------
const { shippedCatalog } = await import(dist("memory/runtime.js"));
const catalog = shippedCatalog();
const severities = ["floor", "reflex", "polish"];
const rules = Object.fromEntries(
  severities.map((s) => [s, catalog.rules.filter((r) => r.severity === s).length]),
);
// Automatic = a static check in the linter; "judge" rules are reviewed by Claude, "render" ones need a browser.
const checkKinds = {};
for (const r of catalog.rules) {
  const kind = r.check?.kind ?? "none";
  checkKinds[kind] = (checkKinds[kind] ?? 0) + 1;
}
const checks = checkKinds.static ?? 0;

// ---------- tests over time (git history) ----------
// Test cases written: it(...) and test(...) calls in tracked *.test.ts files, at every
// commit on main's first-parent line. it.each counts once.
const history = git("log", "--first-parent", "--reverse", "--format=%H %cs", "main")
  .split("\n")
  .map((line) => {
    const [sha, date] = line.split(" ");
    let count = 0;
    try {
      const out = git(
        "grep",
        "-c",
        "-E",
        "^[[:space:]]*(it|test)(\\.[a-z]+)?\\(",
        sha,
        "--",
        "*.test.ts",
      );
      for (const l of out.split("\n")) count += Number(l.split(":").pop()) || 0;
    } catch {
      count = 0; // no test files at this commit
    }
    return { sha: sha.slice(0, 7), date, tests: count };
  });

// ---------- tests passing now ----------
let passing = previous.passing;
if (!process.argv.includes("--skip-tests")) {
  const dir = mkdtempSync(join(tmpdir(), "nervo-stats-"));
  const file = join(dir, "vitest.json");
  spawnSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${file}`], {
    cwd: root,
    stdio: "ignore",
  });
  const r = JSON.parse(readFileSync(file, "utf8"));
  passing = {
    passed: r.numPassedTests,
    failed: r.numFailedTests,
    skipped: r.numPendingTests + r.numTodoTests,
  };
  rmSync(dir, { recursive: true, force: true });
}

// ---------- lint speed (in process, real repo files) ----------
const { loadProject } = await import(dist("reflex/project.js"));
const { runLint } = await import(dist("reflex/run.js"));
const project = loadProject(root, catalog);
// Files the linter reads (HTML, CSS, JSX/TSX); .ts is not a UI file and is skipped.
const speedFiles = [
  "viewer/index.html",
  "viewer/style.css",
  "scaffolds/next-app/app/page.tsx",
].filter((f) => existsSync(join(root, f)));
const lint = speedFiles.map((f) => {
  const lines = readFileSync(join(root, f), "utf8").split("\n").length;
  runLint({ catalog, project, files: [f] }); // warm-up
  const runs = Array.from(
    { length: 15 },
    () => runLint({ catalog, project, files: [f] }).durationMs,
  );
  return { file: f, lines, medianMs: Math.round(median(runs) * 10) / 10 };
});
const machine = `${cpus()[0]?.model.trim() ?? "unknown CPU"}, Node ${process.version}`;

// ---------- package ----------
const pack = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: root, encoding: "utf8" }),
)[0];
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

// ---------- Brain Core nodes ----------
const { NODES } = await import(dist("viewer/core.js"));

const stats = {
  generated: new Date().toISOString().slice(0, 10),
  commit: git("rev-parse", "--short", "HEAD"),
  version: pkg.version,
  rules,
  rulesTotal: catalog.rules.length,
  checks,
  checkKinds,
  patterns: catalog.patterns.length,
  passing,
  history,
  lint,
  machine,
  package: { bytes: pack.size, unpacked: pack.unpackedSize, files: pack.entryCount },
  nodes: {
    connected: NODES.filter((n) => n.status === "connected").length,
    planned: NODES.filter((n) => n.status === "planned").length,
  },
};
writeFileSync(join(assets, "stats.json"), `${JSON.stringify(stats, null, 2)}\n`);

// ---------- graphs ----------
const THEMES = {
  light: { text: "#1f2328", muted: "#59636e", grid: "#d1d9e0", mark: "#0b6797" },
  dark: { text: "#e6edf3", muted: "#9198a1", grid: "#3d444d", mark: "#5fd4ff" },
};
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function svg(w, h, title, desc, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d" font-family="${FONT}">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
${body}
</svg>
`;
}

/** Horizontal bars, one hue, labelled directly; 4 px rounded ends, square at the baseline. */
function barChart(theme, title, note, rows, unit, labelsAbove = false) {
  const t = THEMES[theme];
  const w = 640;
  // Long labels (file paths) go above their bar instead of in a left gutter.
  const left = labelsAbove ? 0 : 190;
  const right = 90;
  const top = labelsAbove ? 62 : 44;
  const row = labelsAbove ? 48 : 34;
  const h = top + rows.length * row + 34;
  const max = Math.max(...rows.map((r) => r.value));
  const scale = (v) => ((w - left - right) * v) / max;
  let body = `<text x="0" y="18" font-size="15" font-weight="600" fill="${t.text}">${esc(title)}</text>\n`;
  if (!labelsAbove)
    body += `<line x1="${left}" y1="${top - 8}" x2="${left}" y2="${top + rows.length * row - 8}" stroke="${t.grid}" stroke-width="1"/>\n`;
  rows.forEach((r, i) => {
    const y = top + i * row;
    const bw = Math.max(2, scale(r.value));
    const rr = Math.min(4, bw / 2);
    body += labelsAbove
      ? `<text x="0" y="${y - 6}" font-size="13" fill="${t.text}">${esc(r.label)}</text>\n`
      : `<text x="${left - 10}" y="${y + 11}" font-size="13" text-anchor="end" fill="${t.text}">${esc(r.label)}</text>\n`;
    body += `<path d="M${left} ${y} h${bw - rr} a${rr} ${rr} 0 0 1 ${rr} ${rr} v${14 - 2 * rr} a${rr} ${rr} 0 0 1 -${rr} ${rr} h-${bw - rr} z" fill="${t.mark}"/>\n`;
    body += `<text x="${left + bw + 8}" y="${y + 11}" font-size="13" fill="${t.text}">${esc(r.text ?? `${fmt(r.value)}${unit}`)}</text>\n`;
  });
  body += `<text x="0" y="${h - 8}" font-size="12" fill="${t.muted}">${esc(note)}</text>\n`;
  return svg(w, h, title, rows.map((r) => `${r.label}: ${r.text ?? r.value}`).join("; "), body);
}

/** A single line over time, 2 px, with the last point marked and labelled. */
function lineChart(theme, title, note, points) {
  const t = THEMES[theme];
  const w = 640;
  const h = 240;
  const pad = { l: 48, r: 70, t: 40, b: 46 };
  const max = Math.max(...points.map((p) => p.value), 1);
  const nice = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / nice) * nice;
  const x = (i) => pad.l + ((w - pad.l - pad.r) * i) / Math.max(1, points.length - 1);
  const y = (v) => h - pad.b - ((h - pad.t - pad.b) * v) / top;
  let body = `<text x="0" y="18" font-size="15" font-weight="600" fill="${t.text}">${esc(title)}</text>\n`;
  for (const v of [0, top / 2, top]) {
    body += `<line x1="${pad.l}" y1="${y(v)}" x2="${w - pad.r}" y2="${y(v)}" stroke="${t.grid}" stroke-width="1"/>\n`;
    body += `<text x="${pad.l - 8}" y="${y(v) + 4}" font-size="12" text-anchor="end" fill="${t.muted}">${fmt(v)}</text>\n`;
  }
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`);
  body += `<path d="${d.join(" ")}" fill="none" stroke="${t.mark}" stroke-width="2" stroke-linejoin="round"/>\n`;
  const last = points.at(-1);
  const lx = x(points.length - 1);
  body += `<circle cx="${lx}" cy="${y(last.value)}" r="4.5" fill="${t.mark}"/>\n`;
  body += `<text x="${lx + 9}" y="${y(last.value) + 4}" font-size="13" fill="${t.text}">${fmt(last.value)}</text>\n`;
  body += `<text x="${pad.l}" y="${h - pad.b + 18}" font-size="12" fill="${t.muted}">${esc(points[0].label)}</text>\n`;
  body += `<text x="${w - pad.r}" y="${h - pad.b + 18}" font-size="12" text-anchor="end" fill="${t.muted}">${esc(last.label)}</text>\n`;
  body += `<text x="0" y="${h - 8}" font-size="12" fill="${t.muted}">${esc(note)}</text>\n`;
  return svg(
    w,
    h,
    title,
    `${points.length} commits from ${points[0].label} (${points[0].value}) to ${last.label} (${last.value})`,
    body,
  );
}

for (const theme of ["light", "dark"]) {
  writeFileSync(
    join(assets, `graph-rules-${theme}.svg`),
    barChart(
      theme,
      `Design rules by severity (${stats.rulesTotal})`,
      `From catalog/rules at ${stats.commit}. ${checks} have a static check; ${checkKinds.judge ?? 0} are judged by Claude, ${checkKinds.render ?? 0} needs a browser.`,
      severities.map((s) => ({ label: s, value: rules[s] })),
      "",
    ),
  );
  writeFileSync(
    join(assets, `graph-tests-${theme}.svg`),
    lineChart(
      theme,
      "Test cases on main, commit by commit",
      `it()/test() calls in *.test.ts at each of ${history.length} first-parent commits (git history).`,
      history.map((p) => ({ label: `${p.date} · ${p.sha}`, value: p.tests })),
    ),
  );
  writeFileSync(
    join(assets, `graph-lint-${theme}.svg`),
    barChart(
      theme,
      "Lint time per file (median of 15 runs)",
      `Measured in process on ${machine}.`,
      lint.map((l) => ({
        label: `${l.file} (${fmt(l.lines)} lines)`,
        value: l.medianMs,
        text: `${l.medianMs} ms`,
      })),
      " ms",
      true,
    ),
  );
}

// ---------- README ----------
// The numbers live in the detailed overview; the README stays short (round 5 D).
const readmePath = join(root, "docs", "OVERVIEW.md");
let readme = readFileSync(readmePath, "utf8");
function between(name, text) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const a = readme.indexOf(start);
  const b = readme.indexOf(end);
  if (a < 0 || b < a) return;
  readme = `${readme.slice(0, a + start.length)}\n${text}\n${readme.slice(b)}`;
}
const kb = (n) => `${Math.round(n / 1024)} KB`;
between(
  "stats",
  [
    "| Rules | Static checks | UI patterns | Tests passing | Lint, median per file | npm package |",
    "|---|---|---|---|---|---|",
    `| ${stats.rulesTotal} (${rules.floor} floor · ${rules.reflex} reflex · ${rules.polish} polish) | ${checks} | ${stats.patterns} | ${passing ? `${fmt(passing.passed)}${passing.failed ? `, ${passing.failed} failing` : ""}${passing.skipped ? ` (${passing.skipped} skipped)` : ""}` : "not measured"} | ${Math.min(...lint.map((l) => l.medianMs))}-${Math.max(...lint.map((l) => l.medianMs))} ms | ${kb(stats.package.bytes)}, ${stats.package.files} files |`,
    "",
    `<sub>Generated by <code>scripts/readme-stats.mjs</code> on ${stats.generated} at commit <code>${stats.commit}</code>. Lint times are from one machine (${esc(machine)}); yours will differ.</sub>`,
  ].join("\n"),
);
const regionName = {
  mind: "Mind core",
  think: "Think",
  remember: "Remember and relay",
  sense: "Sense",
  act: "Act",
};
between(
  "nodes",
  [
    "| Part | Region | Status | What it is | Licence · cost |",
    "|---|---|---|---|---|",
    ...NODES.map(
      (n) =>
        `| ${n.label} | ${regionName[n.region]} | ${n.status === "connected" ? "**CONNECTED**" : `PLANNED · ${n.rating}`} | ${n.what.replace(/\|/g, "\\|")} | ${n.licence.replace(/\|/g, "\\|")} · ${n.cost} |`,
    ),
  ].join("\n"),
);
writeFileSync(readmePath, readme);
console.log(
  `readme-stats: ${stats.rulesTotal} rules, ${checks} checks, ${history.length} commits, tests ${passing ? `${passing.passed} passed, ${passing.failed} failed, ${passing.skipped} skipped` : "skipped"}, lint ${lint.map((l) => l.medianMs).join("/")} ms, package ${kb(stats.package.bytes)}`,
);
