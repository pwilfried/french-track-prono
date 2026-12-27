#!/usr/bin/env bash
# `npm run test:db`: the database tests of the CI (« Database » in ci.yml) against the local
# Supabase, before a PR is opened (#2221). Rebuilds the local database from the branch's migrations,
# then pgTAP, the SQL lint and the adapter tests.
# With files (supabase/tests/*.sql), only these pgTAP tests: npm run test:db -- supabase/tests/x.test.sql
# Local only (the default target of the CLI): options are refused, `--remote` would reach a hosted
# database.
set -euo pipefail
cd "$(dirname "$0")/.."
for arg in "$@"; do
  case "$arg" in -*) echo "Only pgTAP files, no option: $arg" >&2; exit 2 ;; esac
done
# shellcheck source=ci/local-supabase.sh
. ci/local-supabase.sh
# shellcheck source=ci/db-log.sh
. ci/db-log.sh
local_supabase_running || {
  echo "No local Supabase here: the CI of the PR runs these tests." >&2
  exit 1
}

supabase db reset
if [ $# -gt 0 ]; then
  supabase test db "$@"
  exit 0
fi
# On a failure, what Postgres said (#2169), then the exit code of the tests.
on_exit() {
  local status=$?
  [ "$status" -eq 0 ] || report_db_log || true
  exit "$status"
}
watch_db_log
trap on_exit EXIT
supabase test db
# Static checks of the SQL functions (plpgsql_check): fails on errors, not on warnings.
supabase db lint --level error --fail-on error

# The local address and keys, for these tests only: a plain `npm test` keeps to the fakes.
export_local_supabase
export REQUIRE_SUPABASE_TESTS=1
# Same order as the CI: the prediction contract needs open events, and reopening removes the results
# another test reads. The rest of the suite is `npm test`.
npx vitest run src/infra --exclude src/infra/prediction-repository.contract.test.ts
npm run --silent db:open-events
npx vitest run src/infra/prediction-repository.contract.test.ts
