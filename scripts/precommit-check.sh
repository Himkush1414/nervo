#!/usr/bin/env bash
# Refuses a commit when staged files include env files or text that looks like a secret.
# Run before every commit: bash scripts/precommit-check.sh
set -euo pipefail

staged=$(git diff --cached --name-only --diff-filter=ACMR)
[ -z "$staged" ] && { echo "precommit-check: nothing staged"; exit 0; }

fail=0
while IFS= read -r f; do
  case "$(basename "$f")" in
    .env|.env.*) echo "precommit-check: refusing env file: $f" >&2; fail=1 ;;
  esac
done <<< "$staged"

# Token-like patterns (GitHub, npm, Anthropic/OpenAI style keys, private keys).
pattern='(github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)'
if git diff --cached -U0 --diff-filter=ACMR -- . ':(exclude)scripts/precommit-check.sh' ':(exclude)scripts/precommit-check.test.ts' \
  | grep -E '^\+' | grep -qE "$pattern"; then
  echo "precommit-check: staged changes contain a token-like string" >&2
  fail=1
fi

exit $fail
