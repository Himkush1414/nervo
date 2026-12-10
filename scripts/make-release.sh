#!/usr/bin/env bash
# Builds the content of the `release` branch, which the Claude Code
# marketplace installs the plugin from (npm isn't available yet).
#
#   bash scripts/make-release.sh <work-dir>            build, check, commit + tag locally
#   bash scripts/make-release.sh <work-dir> --publish  also push the branch and tag and
#                                                      create the GitHub Release
#
# The branch content is exactly the npm package (from `npm pack`), with a
# package.json and lockfile that list only runtime dependencies, because
# Claude Code installs a plugin's dependencies from its lockfile.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
work="${1:?usage: make-release.sh <work-dir> [--publish]}"
publish="${2:-}"
cd "$repo"

[ "$(git branch --show-current)" = "main" ] || { echo "Run on main"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Working tree not clean"; exit 1; }
version="$(node -p "require('./package.json').version")"
tag="v$version"
[ "$(node -p "require('./.claude-plugin/plugin.json').version")" = "$version" ] || { echo "plugin.json version differs"; exit 1; }
if git rev-parse -q --verify "refs/tags/$tag" > /dev/null; then echo "Tag $tag already exists"; exit 1; fi

echo "== checks"
npm run -s verify > "$work.verify.log" 2>&1 || { echo "verify failed, see $work.verify.log"; exit 1; }
npm run -s gen:check

echo "== pack"
rm -rf "$work" && mkdir -p "$work"
tgz="$work/$(npm pack --silent --pack-destination "$work" | tail -1)"
mkdir "$work/content" && tar -xzf "$tgz" -C "$work/content" --strip-components=1

echo "== runtime-only package.json and lockfile"
node -e '
const fs = require("fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
delete p.devDependencies; delete p.scripts;
fs.writeFileSync(process.argv[1], JSON.stringify(p, null, 2) + "\n");
' "$work/content/package.json"
(cd "$work/content" && npm install --package-lock-only --ignore-scripts --no-audit --no-fund --silent)

echo "== simulate the Claude Code plugin install"
cp -r "$work/content" "$work/install-test"
(cd "$work/install-test" && npm ci --ignore-scripts --no-audit --no-fund --silent \
  && [ "$(node dist/cli/index.js --version)" = "$version" ] \
  && node dist/cli/index.js rules --json > /dev/null \
  && claude plugin validate . > "$work/validate.log" 2>&1 && grep -q "Validation passed" "$work/validate.log")
echo "   install + run + claude plugin validate: ok"

echo "== commit to the release branch"
wt="$work/branch"
git fetch -q origin release 2>/dev/null || true
if git rev-parse -q --verify refs/heads/release > /dev/null; then
  git worktree add -q "$wt" release
elif git rev-parse -q --verify refs/remotes/origin/release > /dev/null; then
  git worktree add -q -b release "$wt" origin/release
else
  git worktree add -q --detach "$wt"
  (cd "$wt" && git checkout -q --orphan release && git rm -rq --cached . && git clean -fdxq)
fi
(cd "$wt" && find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} + \
  && cp -r "$work/content/." . \
  && git add -A \
  && git commit -qm "release: $tag

Built from main $(git -C "$repo" rev-parse --short HEAD) by scripts/make-release.sh." \
  && git tag -a "$tag" -m "Nervo $version")
echo "   release branch commit $(git -C "$wt" rev-parse --short HEAD), tag $tag"

notes="$work/notes.md"
node -e '
const fs = require("fs");
const log = fs.readFileSync(process.argv[1], "utf8");
const part = log.split(/^## /m).find((s) => s.startsWith(process.argv[2]));
fs.writeFileSync(process.argv[3], (part ?? "").replace(/^[^\n]*\n/, "").trim() + "\n");
' CHANGELOG.md "$version" "$notes"

if [ "$publish" = "--publish" ]; then
  echo "== publish"
  git push -q origin release "$tag"
  gh release create "$tag" "$tgz" --title "Nervo $version" --notes-file "$notes" --verify-tag
  echo "   published $tag"
else
  echo "== not published. To publish:"
  echo "   git push origin release $tag"
  echo "   gh release create $tag $tgz --title 'Nervo $version' --notes-file $notes --verify-tag"
fi
git worktree remove --force "$wt"
