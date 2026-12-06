#!/usr/bin/env bash
# Full e2e suite, or only the tests that failed? (owner's decision, 6 Dec 2026, #1396)
# Reads the files changed since a failed pre-production e2e pass, one per line, on stdin and prints:
#   partial  no app file changed (src/, supabase/, public/, dependencies, app config) and a test or
#            pre-production script did (e2e/, ci/preprod/): only the failed tests run again (the app is
#            the same code as in the failed pass, so each test has still passed on this app);
#   full     an app file changed, or nothing that could fix a test (docs, agents only): the whole suite;
#   none     nothing changed: no new pass (a rerun without a commit is never automatic, AGENTS.md).
set -uo pipefail
# The deployed app (what the pre-production serves and the tests exercise): a change there needs
# the whole suite. Docs, agents, workflows and tooling do not change the app (#1396: v0.38 ran the
# full suite again because the PR adding this script was merged after the failed pass).
APP='^(src/|supabase/|public/|package\.json$|package-lock\.json$|next\.config\.ts$|playwright\.config\.ts$|tsconfig\.json$|vercel\.json$|\.nvmrc$)'
files=$(grep -v '^[[:space:]]*$' || true)
if [ -z "$files" ]; then
  echo none
elif grep -qE "$APP" <<< "$files"; then
  echo full
elif grep -qE '^(e2e/|ci/preprod/)' <<< "$files"; then
  echo partial
else
  # Nothing that could fix a test changed (docs, agents only): a rerun would only retry it.
  echo full
fi
