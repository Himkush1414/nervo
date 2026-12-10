#!/usr/bin/env bash
# Clean-room check of the package a user would get: packs it, installs the
# tarball into an empty project (needs network for zod and yaml), and runs the
# installed CLI. Run before every release.
# Usage: bash scripts/smoke-pack.sh [work-dir]
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
work="${1:-$(mktemp -d)}"
rm -rf "$work/smoke" && mkdir -p "$work/smoke"
cd "$repo" && npm run -s build
tgz="$(npm pack --silent --pack-destination "$work/smoke" | tail -1)"
cd "$work/smoke"
mkdir app && cd app
echo '{"name":"smoke-app","private":true}' > package.json
npm install --no-audit --no-fund --silent "../$tgz"
nervo() { ./node_modules/.bin/nervo "$@"; }
step() { printf '  %-40s' "$1"; }
step "version";            nervo --version
step "rules (30 expected)"; nervo rules --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const n=JSON.parse(s).length;if(n!==30)process.exit(1);console.log(n)})'
step "init";               nervo init > /dev/null && echo ok
step "doctor";             nervo doctor > /dev/null && echo ok
mkdir -p src && echo '<img src="a.png">' > src/bad.html
step "lint finds the floor issue (exit 1)"; set +e; nervo lint --quiet > /dev/null; rc=$?; set -e; [ "$rc" = 1 ] && echo ok || { echo "got $rc"; exit 1; }
rm src/bad.html
step "lint clean project (exit 0)"; nervo lint --quiet > /dev/null && echo ok
step "new static-site";    nervo new static-site site > /dev/null && (cd site && ../node_modules/.bin/nervo lint --quiet > /dev/null) && echo ok
step "mcp handshake";      printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | nervo mcp | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=s.trim().split("\n").map(JSON.parse);if(l[1].result.tools.length!==6)process.exit(1);console.log("6 tools")})'
step "hook post-tool-use"; printf '{"session_id":"x","cwd":"%s","tool_name":"Write","tool_input":{"file_path":"%s/site/index.html"}}' "$PWD" "$PWD" | nervo hook post-tool-use; echo "ok (silent = clean)"
step "plugin files";       for f in .claude-plugin/plugin.json hooks/hooks.json skills/nervo-design/SKILL.md bin/nervo dist/viewer/index.html; do [ -e "node_modules/nervo-wns/$f" ] || { echo "missing $f"; exit 1; }; done; echo ok
echo "smoke-pack: $tgz works from a clean install (in $work/smoke)"
