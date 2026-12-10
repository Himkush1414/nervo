#!/usr/bin/env bash
# Merges the current branch's pull request only when every local check passes.
# Used while GitHub CI is unavailable. Usage: bash scripts/merge-pr.sh
set -euo pipefail

if [ -n "$(git status --porcelain)" ]; then
  echo "merge-pr: working tree is not clean" >&2
  exit 1
fi
if [ "$(git rev-parse HEAD)" != "$(git rev-parse @{u} 2>/dev/null)" ]; then
  echo "merge-pr: branch is not pushed" >&2
  exit 1
fi

log=$(mktemp)
if ! npm run -s verify >"$log" 2>&1; then
  tail -40 "$log" >&2
  echo "merge-pr: npm run verify failed, not merging" >&2
  exit 1
fi
grep -E "Tests " "$log" || true
if ! npm run -s gen:check >"$log" 2>&1; then
  cat "$log" >&2
  echo "merge-pr: generated files are stale, not merging" >&2
  exit 1
fi

# Remote checks, when any exist, must pass too.
if checks=$(gh pr checks 2>&1); then
  echo "$checks"
elif ! grep -q "no checks reported" <<<"$checks"; then
  echo "$checks" >&2
  echo "merge-pr: remote checks are failing or pending, not merging" >&2
  exit 1
fi

gh pr merge --merge --delete-branch
