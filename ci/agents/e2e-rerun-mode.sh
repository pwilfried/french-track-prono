#!/usr/bin/env bash
# Full e2e suite, or only the tests that failed? (owner's decision, 6 Dec 2026, #1396)
# Reads the files changed since a failed pre-production e2e pass, one per line, on stdin and prints:
#   partial  every changed file is under e2e/: only the failed tests run again (the app is the same
#            code as in the failed pass, so each test has still passed on this app);
#   full     any other file changed (app, database, config, dependencies): the whole suite;
#   none     nothing changed: no new pass (a rerun without a commit is never automatic, AGENTS.md).
set -uo pipefail
files=$(grep -v '^[[:space:]]*$' || true)
if [ -z "$files" ]; then
  echo none
elif grep -qv '^e2e/' <<< "$files"; then
  echo full
else
  echo partial
fi
