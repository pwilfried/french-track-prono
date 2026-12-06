#!/usr/bin/env bash
# Loads the pre-production demo set and its invented year of history (#1400) into the local
# Supabase of the CI, before the e2e tests, so that a test fragile on a busy database breaks in the
# PR and not at the release (#1394, #1398). Local database only.
# Usage: ci/e2e-load-history.sh   (after `supabase start`)
# Env: DATABASE_URL (default: the local Supabase database).
set -euo pipefail
url="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
case "$url" in
  *127.0.0.1* | *localhost*) ;;
  *) echo "Refusing to load the history outside the local database" >&2; exit 1 ;;
esac
# Switched on by the file ci/e2e-history-on (REX of 6 Dec. 2026): the PR that adds it also makes the
# e2e tests that needed an empty database robust, and its own CI checks them with the history.
[ -f ci/e2e-history-on ] || { echo "History off (no ci/e2e-history-on): nothing loaded"; exit 0; }
for file in supabase/preprod/demo.sql supabase/preprod/history.sql; do
  echo "Loading $file"
  psql "$url" -v ON_ERROR_STOP=1 -q -f "$file" > /dev/null
done
