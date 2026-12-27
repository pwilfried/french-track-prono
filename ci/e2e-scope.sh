#!/usr/bin/env bash
# Which end-to-end tests does this change need? Writes to $GITHUB_OUTPUT:
#   e2e=true|false   false: the suite is skipped;
#   mode=full|partial|none;
#   specs=<files>    the spec files of a partial pass, space-separated (empty otherwise).
#
# 1. Skipped (owner's decision, 22 Nov 2026): a PR, or a push to main, that touches neither the
#    app, the database nor the tests (docs, agents, pre-production scripts, GitHub settings). The
#    critical journeys still run against pre-production once per version (ci/agents/release.sh).
#    ci/preprod/cleanup-e2e.sql counts as a test file: the e2e teardown runs it in the CI (#2734).
# 2. Partial (#1678): on a PR, when the latest push only changes spec files of e2e/ (a test
#    repaired), only those files run: the app is the code that the previous pass ran. A change to
#    src/, supabase/, an e2e helper (fixtures, players…), the config or anything else runs all.
# 3. Full otherwise, and always on main. The run attempt 2 of a CI is always full: agents-merge
#    runs a partial CI again before it merges the PR (ci/agents/merge-sweep.sh), so a PR is never
#    merged on a partial pass. When the changed files cannot be read, the whole suite runs.
#
# Env: GH_TOKEN, REPO, EVENT (github.event_name), PR (number), BEFORE, AFTER (SHAs of the push,
# of the PR's latest push on a pull_request event), GITHUB_RUN_ATTEMPT.
# PR_FILES and PUSHED_FILES, one per line, stand for the API in the tests (tools/e2e-scope.test.ts).
set -uo pipefail

APP='^(src/|supabase/|e2e/|public/|package\.json$|package-lock\.json$|next\.config\.ts$|playwright\.config\.ts$|tsconfig\.json$|vercel\.json$|\.nvmrc$|\.github/workflows/ci\.yml$|ci/supabase-env\.sh$|ci/preprod/cleanup-e2e\.sql$|ci/e2e-scope\.sh$)'
SPEC='^e2e/.*\.spec\.ts$'

out() { # $1 mode, $2 reason, $3 specs
  local e2e=true
  [ "$1" = none ] && e2e=false
  printf 'e2e=%s\nmode=%s\nspecs=%s\n' "$e2e" "$1" "${3:-}" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "e2e: $1 ($2)${3:+: $3}"
}

compare() { # files changed between two SHAs, fails when they cannot be read
  [ -n "${1:-}" ] && [ "${1//0/}" != "" ] && [ -n "${2:-}" ] || return 1
  gh api "repos/$REPO/compare/$1...$2" --jq '.files[].filename'
}

if [ -n "${PR_FILES+set}" ]; then
  files=$PR_FILES
elif [ "$EVENT" = pull_request ]; then
  files=$(gh api --paginate "repos/$REPO/pulls/$PR/files" --jq '.[].filename') || { out full "PR files not readable"; exit 0; }
elif [ "$EVENT" = push ]; then
  files=$(compare "${BEFORE:-}" "${AFTER:-}") || { out full "pushed files not readable"; exit 0; }
else
  out full "no diff to read"
  exit 0
fi

[ -n "$files" ] || { out full "empty file list"; exit 0; }
grep -qE "$APP" <<< "$files" || { out none "no app, database or test file changed"; exit 0; }

[ "$EVENT" = pull_request ] || { out full "the change touches the app"; exit 0; }
[ "${GITHUB_RUN_ATTEMPT:-1}" = 1 ] || { out full "run again: a full pass before the merge"; exit 0; }

if [ -n "${PUSHED_FILES+set}" ]; then
  pushed=$PUSHED_FILES
else
  pushed=$(compare "${BEFORE:-}" "${AFTER:-}") || { out full "first push, or its files not readable"; exit 0; }
fi
pushed=$(grep -v '^[[:space:]]*$' <<< "$pushed" || true)

[ -n "$pushed" ] || { out full "no file in the latest push"; exit 0; }
if grep -qvE "$SPEC" <<< "$pushed"; then
  out full "the latest push changes more than e2e spec files"
  exit 0
fi
specs=""
while read -r f; do
  [ -f "$f" ] || { out full "$f was removed"; exit 0; }
  specs="${specs:+$specs }$f"
done <<< "$pushed"
out partial "the latest push only changes e2e spec files" "$specs"
