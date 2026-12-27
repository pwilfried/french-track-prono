#!/usr/bin/env bash
# `npm run test:e2e:local -- e2e/x.spec.ts`: a new or changed end-to-end spec on the agent's runner,
# before the push (#2514). Same steps as the end-to-end job of ci.yml, on the local Supabase only:
# database rebuilt from the branch's migrations, app built, demo set and history loaded, then the
# spec files given. The whole suite stays with the CI of the PR.
# Without a local Supabase or a browser, it says « NOT RUN » and exits 0: the CI runs the spec.
# Exits 2 on a wrong argument, else with the status of the step that failed or of Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=ci/local-supabase.sh
. ci/local-supabase.sh

[ $# -gt 0 ] || { echo "Usage: npm run test:e2e:local -- e2e/x.spec.ts" >&2; exit 2; }
for spec in "$@"; do
  case "$spec" in e2e/*.spec.ts) [ -f "$spec" ] && continue ;; esac
  echo "Not an existing e2e/*.spec.ts file: $spec" >&2
  exit 2
done

not_run() { echo "NOT RUN: $1. The CI of the PR runs $specs."; exit 0; }
specs="$*"
local_supabase_running || not_run "no local Supabase here"
command -v psql > /dev/null || not_run "no psql here"
npx playwright install chromium || not_run "no Chromium for Playwright"

# Never a deployed app or a hosted database, whatever the environment holds.
unset E2E_BASE_URL SUPABASE_DB_URL DATABASE_URL PUBLIC_CACHE_FLUSH_URL VERCEL_AUTOMATION_BYPASS_SECRET
export_local_supabase
# As in ci.yml: the seeded competition, and a test push key (its private half was thrown away).
export COMPETITION_SLUG=ultimate-championship-2026
export NEXT_PUBLIC_VAPID_PUBLIC_KEY=BLPG-ATns5ecNrsztBZUK5mdAxlPfYsSMPkz24H7SBxl4RTTpZHGYMLX60hboJ2uWQhiXiZCv68QAg-x8V4TjqA

supabase db reset
for file in open_events demo_players lock_demo_events; do
  psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -q -f "supabase/dev/$file.sql"
done
npm run build
ci/e2e-load-history.sh
npx playwright test "$@"
