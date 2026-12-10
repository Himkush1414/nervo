import { execFileSync } from "node:child_process";

// Builds once before any test file runs. Several tests run the built CLI
// (dist/), and building inside each file could race when files run in parallel.
export function setup(): void {
  execFileSync("npm", ["run", "-s", "build"], { stdio: "ignore" });
}
