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
command -v supabase > /dev/null && supabase status > /dev/null 2>&1 || {
  echo "No local Supabase here: the CI of the PR runs these tests." >&2
  exit 1
}

supabase db reset
supabase test db "$@"
[ $# -eq 0 ] || exit 0
# Static checks of the SQL functions (plpgsql_check): fails on errors, not on warnings.
supabase db lint --level error --fail-on error

# The local address and keys, for these tests only: a plain `npm test` keeps to the fakes.
GITHUB_ENV=$(mktemp)
export GITHUB_ENV
ci/supabase-env.sh
set -a
# shellcheck disable=SC1090
. "$GITHUB_ENV"
set +a
rm -f "$GITHUB_ENV"
export REQUIRE_SUPABASE_TESTS=1
# Same order as the CI: the prediction contract needs open events, and reopening removes the results
# another test reads. The rest of the suite is `npm test`.
npx vitest run src/infra --exclude src/infra/prediction-repository.contract.test.ts
supabase db query --file supabase/dev/open_events.sql > /dev/null
npx vitest run src/infra/prediction-repository.contract.test.ts
