// Creates a new rule skeleton: node scripts/new-rule.mjs <area> <id> [css|html]
// Writes catalog/rules/<area>/<id>.yaml and good/bad fixtures. Never overwrites.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AREAS = [
  "a11y",
  "motion",
  "typography",
  "color",
  "tokens",
  "effects",
  "layout",
  "content",
  "states",
  "performance",
];
const [area, id, ext = "css"] = process.argv.slice(2);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "catalog");

function fail(msg) {
  console.error(msg);
  process.exit(1);
}
if (!AREAS.includes(area ?? ""))
  fail(`Usage: new-rule <area> <id> [css|html]\nAreas: ${AREAS.join(", ")}`);
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(id ?? ""))
  fail("The id must be kebab-case with at least two words.");
if (!["css", "html"].includes(ext)) fail("Fixture type must be css or html.");

const yamlPath = join(root, "rules", area, `${id}.yaml`);
if (existsSync(yamlPath)) fail(`Already exists: ${yamlPath}`);
const comment = (text) => (ext === "css" ? `/* ${text} */` : `<!-- ${text} -->`);
const today = new Date().toISOString().slice(0, 10);

const files = {
  [yamlPath]: `id: ${id}
title: TODO one-line rule title
area: ${area}
severity: reflex
modes: [all]
why: >
  TODO why this matters for the people using the page, in plain words.
do:
  - TODO what to do instead.
dont:
  - TODO the mistake this rule catches.
check:
  kind: static
  impl: TODO-check-name
sources:
  # Floor rules need at least one primary source. Open the URL before adding it.
  - title: TODO source title
    url: https://example.org/TODO
    checked: ${today}
examples:
  bad: fixtures/${id}/bad.${ext}
  good: fixtures/${id}/good.${ext}
since: 0.1.0
status: experimental
`,
  [join(root, "fixtures", id, `bad.${ext}`)]:
    `${comment("nervo-expect: 1")}\n${comment("TODO code that breaks the rule")}\n`,
  [join(root, "fixtures", id, `good.${ext}`)]: `${comment("TODO code that follows the rule")}\n`,
};
for (const [path, body] of Object.entries(files)) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  console.log(`created ${path}`);
}
console.log("Next: fill in the TODOs, then run npm run gen and npm test.");
