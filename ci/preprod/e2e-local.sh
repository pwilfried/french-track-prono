#!/usr/bin/env bash
# The pre-production e2e passes against a build on the GitHub runner, not the Vercel pre-production
# (#2032). Production and pre-production share the Vercel team's monthly credit, and usage past it
# is billed. A pass sends thousands of requests: here they stay on
# the runner. The app is built and served on localhost, wired to the pre-production Supabase
# project (same database, same demo set as the Vercel pre-production), then Playwright runs.
# Usage: ci/preprod/e2e-local.sh [playwright test arguments…]   Exits with Playwright's status.
# Env (the `preprod` environment secrets only, never printed): NEXT_PUBLIC_SUPABASE_URL,
#   SUPABASE_SERVICE_ROLE_KEY (server side only), PUBLIC_CACHE_FLUSH_SECRET, PREPROD_PROJECT_REF,
#   SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN; optional SUPABASE_ANON_KEY (else read from the
#   Supabase Management API, the public anon key only).
#   PROBE_* (ci/preprod/db-probe.sh), PREPROD_DB_SLOW_FILE (preprod-db-slow),
#   PREPROD_DB_REFUSED_FILE (preprod-db-refused).
#   E2E_SKIP_BUILD=1 reuses an existing build (tests only); E2E_SERVER_WAIT: seconds (60).
set -euo pipefail

port=3000
# localhost only: the server is never reachable from outside the runner.
host=localhost
base="http://$host:$port"

ref=${PREPROD_PROJECT_REF:?PREPROD_PROJECT_REF is needed}
if [ "${SUPABASE_PROJECT_REF:-}" != "$ref" ]; then
  echo "::error::SUPABASE_PROJECT_REF is not the pre-production project: no test run."
  exit 1
fi
if [ "${NEXT_PUBLIC_SUPABASE_URL:-}" != "https://$ref.supabase.co" ]; then
  echo "::error::NEXT_PUBLIC_SUPABASE_URL must be https://$ref.supabase.co: no test run."
  exit 1
fi
if [ -z "${SUPABASE_SERVICE_ROLE_KEY:-}" ] || [ -z "${PUBLIC_CACHE_FLUSH_SECRET:-}" ]; then
  echo "::error::SUPABASE_SERVICE_ROLE_KEY and PUBLIC_CACHE_FLUSH_SECRET are needed: no test run."
  exit 1
fi

# A starved database fails every test (#2084): wait for it first (ci/preprod/db-probe.sh), before
# the Management API is read for the anon key, so a refused token is named (#2723). Still starved:
# no build, no test, and a marker file that tells ci/preprod/regression-report.sh to file nothing
# (no test ran). Refused: the probe leaves its own file, and the report tells the owner.
if ! "$(dirname "$0")/db-probe.sh"; then
  [ -f "${PREPROD_DB_REFUSED_FILE:-preprod-db-refused}" ] || : > "${PREPROD_DB_SLOW_FILE:-preprod-db-slow}"
  exit 1
fi

# The public anon key: the secret when set, else the Management API (anon key only).
anon=${SUPABASE_ANON_KEY:-}
if [ -z "$anon" ]; then
  anon=$(curl -sS --max-time 30 -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-}" \
    "https://api.supabase.com/v1/projects/$ref/api-keys" |
    node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        try {
          const keys = JSON.parse(s);
          const anon = Array.isArray(keys) && keys.find((k) => k.name === "anon");
          if (anon && anon.api_key) process.stdout.write(anon.api_key);
        } catch {}
      });
    ') || anon=""
fi
if [ -z "$anon" ]; then
  echo "::error::No anon key for the pre-production project (secret SUPABASE_ANON_KEY, or the Management API): no test run."
  exit 1
fi
[ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$anon"
if [ "$anon" = "$SUPABASE_SERVICE_ROLE_KEY" ]; then
  echo "::error::The anon key is the service_role key: no test run."
  exit 1
fi

export NEXT_PUBLIC_SUPABASE_ANON_KEY="$anon"
export NEXT_PUBLIC_SITE_URL="$base"
export NEXT_PUBLIC_SITE_NOINDEX=1
export PREPROD_DEMO_LOGIN=1
# Nothing of Vercel's: no bypass secret sent to the local server, the cache flushed there.
unset VERCEL_AUTOMATION_BYPASS_SECRET PUBLIC_CACHE_FLUSH_URL VERCEL_ENV

# The service_role key stays server side: never in a variable the build puts in the browser.
while IFS= read -r name; do
  if [ "${!name}" = "$SUPABASE_SERVICE_ROLE_KEY" ]; then
    echo "::error::$name holds the service_role key: it would reach the browser. No test run."
    exit 1
  fi
done < <(compgen -e | grep '^NEXT_PUBLIC_' || true)

if [ "${E2E_SKIP_BUILD:-}" != 1 ]; then
  npm run build
fi

log=$(mktemp)
npx next start -H "$host" -p "$port" > "$log" 2>&1 &
server=$!
stop() { kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; }
trap stop EXIT

wait_for=${E2E_SERVER_WAIT:-60}
ready=false
for _ in $(seq 1 "$wait_for"); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$base/" || true)
  if [ -n "$code" ] && [ "$code" != 000 ]; then
    ready=true
    break
  fi
  kill -0 "$server" 2>/dev/null || break
  sleep 1
done
if [ "$ready" != true ]; then
  echo "::error::The app did not answer on $base within ${wait_for}s."
  tail -n 40 "$log" || true
  exit 1
fi
echo "App served on $base (pre-production Supabase $ref)."

status=0
E2E_BASE_URL="$base" npx playwright test "$@" || status=$?
exit "$status"
