#!/usr/bin/env bash
# Applies the migrations on the pre-production database (#1993): `supabase db push`, tried once
# more after DB_PUSH_RETRY_DELAY seconds (120 by default) when it could not connect (« failed to
# connect », e.g. EAUTHQUERY on the free Nano instance after a long e2e pass). A migration error
# is never retried: it fails at once. This is a connection retry, not a rerun of a test.
# The command is never printed (no `set -x`): the password stays in SUPABASE_DB_PASSWORD.
# Then the pre-production schedules of the pg_cron jobs (ci/preprod/cron-preprod.sql, #2084),
# through the Management API: a failure there is a warning, the deploy goes on.
# Env: SUPABASE_DB_PASSWORD; SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF (ci/preprod/load-sql.sh).
set -euo pipefail
here=$(dirname "$0")
: "${SUPABASE_DB_PASSWORD:?SUPABASE_DB_PASSWORD is needed}"
log=$(mktemp)
trap 'rm -f "$log"' EXIT
push() { supabase db push --remote --yes --password "$SUPABASE_DB_PASSWORD" 2>&1 | tee "$log"; }
slow_cron() {
  "$here/load-sql.sh" "$here/cron-preprod.sql" ||
    echo "::warning::The pg_cron jobs keep their schedules in pre-production (ci/preprod/cron-preprod.sql failed)."
}
if push; then
  slow_cron
  exit 0
fi
if ! grep -qi 'failed to connect' "$log"; then
  echo "::error::The migrations failed (not a connection error): no retry."
  exit 1
fi
delay=${DB_PUSH_RETRY_DELAY:-120}
echo "::warning::Could not connect to the pre-production database: one more try in ${delay}s."
sleep "$delay"
push
slow_cron
