// Copies the viewer's static files next to its compiled JS in dist/viewer, and
// bundles the 3D view (viewer/src/body3d.ts plus three.js) into body3d.js.
// tsc compiles the rest of the viewer file by file (no bundler, D-036); only
// the 3D view needs three's modules, so only it goes through esbuild (D-050).
import { copyFileSync, cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist", "viewer");
mkdirSync(out, { recursive: true });
for (const file of ["index.html", "style.css", "icons.svg", "LICENSE-lucide.txt"])
  copyFileSync(join(root, "viewer", file), join(out, file));
// Fonts (SIL OFL 1.1) with their licences, so the viewer works offline.
rmSync(join(out, "fonts"), { recursive: true, force: true });
cpSync(join(root, "viewer", "fonts"), join(out, "fonts"), { recursive: true });
// The logo mark and favicons (the large logo stays in docs/assets, out of the package).
rmSync(join(out, "brand"), { recursive: true, force: true });
cpSync(join(root, "viewer", "brand"), join(out, "brand"), { recursive: true });
// Serve and ship only what the page loads: tsc also emits modules that are
// bundled into body3d.js, and files of removed sources would linger.
const SERVED = new Set([
  "index.html",
  "style.css",
  "app.js",
  "scheduler.js",
  "core.js",
  "command.js",
  "chat.js",
  "charts.js",
  "overview.js",
  "panels.js",
  "rings.js",
  "body3d.js",
  "fonts",
  "brand",
  "icons.svg",
  "LICENSE-lucide.txt",
]);
for (const file of readdirSync(out)) if (!SERVED.has(file)) rmSync(join(out, file));

const result = await build({
  entryPoints: [join(root, "viewer", "src", "body3d.ts")],
  outfile: join(out, "body3d.js"),
  bundle: true,
  format: "esm",
  target: "es2022",
  minify: true,
  legalComments: "eof",
  // The meshopt decoder's notice is a line comment, which esbuild drops; keep it.
  banner: {
    js: "/*! Includes the meshoptimizer decoder (three/examples/jsm/libs/meshopt_decoder.module.js): MIT License, Copyright (C) 2016-2026 Arseny Kapoulkine. */",
  },
  metafile: true,
  logLevel: "warning",
});
const bytes = Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0);
console.log(
  `build-viewer: copied index.html, style.css, icons, fonts; body3d.js ${(bytes / 1024).toFixed(0)} KB`,
);
