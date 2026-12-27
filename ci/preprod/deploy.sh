#!/usr/bin/env bash
# Deploys main to the Vercel pre-production and smoke-tests it (ci/vercel-deploy.sh), unless the
# Vercel team is paused (#2032), as a spend limit set in Vercel does when it is reached (Spend
# Management, docs/SETUP.md): every page answers 503 DEPLOYMENT_PAUSED and every deploy
# fails. Then nothing is deployed, one line says so in the run summary, and the run stays green:
# the e2e passes run on the runner (ci/preprod/e2e-local.sh), not on Vercel. Once Vercel answers
# again, the deploy and its smoke test are normal checks again. Production never goes through here.
# Usage: ci/preprod/deploy.sh   Env: as ci/vercel-deploy.sh; optional VERCEL_AUTOMATION_BYPASS_SECRET.
set -euo pipefail
base=https://french-track-preprod.vercel.app
here=$(cd "$(dirname "$0")" && pwd)
deploy="${VERCEL_DEPLOY:-$here/../vercel-deploy.sh}"

headers=()
if [ -n "${VERCEL_AUTOMATION_BYPASS_SECRET:-}" ]; then
  headers=(-H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET")
fi
answer=$(mktemp)
status=$(curl -sS -D "$answer" -o "$answer.body" -w '%{http_code}' --max-time 20 "${headers[@]}" "$base/" || true)
if [ "$status" = 503 ] && cat "$answer" "$answer.body" 2>/dev/null | grep -q DEPLOYMENT_PAUSED; then
  line="Vercel pre-production paused ($base answers 503 DEPLOYMENT_PAUSED, see the team's spend limit): not deployed, no smoke test. The e2e passes run on the runner."
  echo "::warning::$line"
  [ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "⚠️ $line" >> "$GITHUB_STEP_SUMMARY"
  rm -f "$answer" "$answer.body"
  exit 0
fi
rm -f "$answer" "$answer.body"

exec "$deploy" "$base"
