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
for file in supabase/preprod/demo.sql supabase/preprod/history.sql; do
  echo "Loading $file"
  psql "$url" -v ON_ERROR_STOP=1 -q -f "$file" > /dev/null
done
