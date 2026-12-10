#!/usr/bin/env bash
# Creates each scaffold in a temporary folder, lints it, and for next-app runs
# a real `npm install` + `next build` (needs network, ~400 MB). Run before a
# release; GitHub CI would do this, but the workflow can't be pushed yet.
# Usage: bash scripts/check-scaffolds.sh [work-dir]
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
work="${1:-$(mktemp -d)}"
mkdir -p "$work"
cli="$repo/dist/cli/index.js"
[ -f "$cli" ] || (cd "$repo" && npm run -s build)
for t in static-site next-app; do
  rm -rf "$work/check-$t"
  node "$cli" new "$t" "$work/check-$t" > /dev/null
  (cd "$work/check-$t" && node "$cli" lint --fail-on polish --quiet)
done
cd "$work/check-next-app"
npm install --no-audit --no-fund --silent
npx --no-install next build
echo "check-scaffolds: all scaffolds lint clean and next-app builds (in $work)"
