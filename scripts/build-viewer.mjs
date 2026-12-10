// Copies the viewer's static files next to its compiled JS in dist/viewer.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist", "viewer");
mkdirSync(out, { recursive: true });
for (const file of ["index.html", "style.css"])
  copyFileSync(join(root, "viewer", file), join(out, file));
console.log("build-viewer: copied index.html, style.css");
