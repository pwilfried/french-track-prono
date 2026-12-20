#!/usr/bin/env bash
# Applies the migrations on the pre-production database (#1993): `supabase db push`, tried once
# more after DB_PUSH_RETRY_DELAY seconds (120 by default) when it could not connect (« failed to
# connect », e.g. EAUTHQUERY on the free Nano instance after a long e2e pass). A migration error
# is never retried: it fails at once. This is a connection retry, not a rerun of a test.
# The command is never printed (no `set -x`): the password stays in SUPABASE_DB_PASSWORD.
# Env: SUPABASE_DB_PASSWORD.
set -euo pipefail
: "${SUPABASE_DB_PASSWORD:?SUPABASE_DB_PASSWORD is needed}"
log=$(mktemp)
trap 'rm -f "$log"' EXIT
push() { supabase db push --remote --yes --password "$SUPABASE_DB_PASSWORD" 2>&1 | tee "$log"; }
push && exit 0
if ! grep -qi 'failed to connect' "$log"; then
  echo "::error::The migrations failed (not a connection error): no retry."
  exit 1
fi
delay=${DB_PUSH_RETRY_DELAY:-120}
echo "::warning::Could not connect to the pre-production database: one more try in ${delay}s."
sleep "$delay"
push
