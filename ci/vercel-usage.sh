#!/usr/bin/env bash
# Weekly check of the Vercel team's usage against the free Hobby allowance (#2033): a team over
# its monthly allowance can be paused for up to 30 days, production included.
# Usage: ci/vercel-usage.sh
# Env: VERCEL_TOKEN (read from the GitHub secret, never printed), VERCEL_ORG_ID (the team);
#      GH_TOKEN (issues: write), GITHUB_REPOSITORY, GITHUB_RUN_ID, AGENTS_OWNER (owners to notify);
#      optional VERCEL_USAGE_NOW (ISO date-time, tests), VERCEL_USAGE_THRESHOLD (percent, 60).
#   1. Reads the charges of the team over the last 30 days (GET /v1/billing/charges, FOCUS JSONL,
#      one row per product and day). Read only: GET, nothing else.
#   2. Adds them up per watched resource and compares each with the Hobby allowance below.
#   3. At the threshold or above on any resource: opens one issue « Vercel : consommation à X % »
#      (X: the highest share), or comments the open one (marker <!-- vercel-usage -->). Under it,
#      nothing on GitHub.
#   On an API refusal or an answer it cannot read, the job fails with an enumerated code
#   (vercel_usage_*) and the same issue says so (« Vercel : consommation illisible »).
set -euo pipefail

# Hobby allowance per month, read on https://vercel.com/docs/plans/hobby on 21 Dec 2026
# (docs/SETUP.md, « Consommation Vercel »). Name | ServiceName pattern | kind | allowance.
resources='Active CPU|active cpu|hours|4
Function Invocations|function invocations|count|1000000
Fast Data Transfer|^fast data transfer|gigabytes|100
Fast Origin Transfer|^fast origin transfer|gigabytes|10
Image Transformations|image (optimization )?transformations|count|5000'

fail() {
  echo "::error::$1: $2"
  exit 1
}
if [ -z "${VERCEL_TOKEN:-}" ] || [ -z "${VERCEL_ORG_ID:-}" ]; then
  fail vercel_usage_missing_env "VERCEL_TOKEN and VERCEL_ORG_ID are needed (docs/SETUP.md)."
fi
repo=${GITHUB_REPOSITORY:?}
threshold=${VERCEL_USAGE_THRESHOLD:-60}
marker="<!-- vercel-usage -->"
run_url="${GITHUB_SERVER_URL:-https://github.com}/$repo/actions/runs/${GITHUB_RUN_ID:-0}"
owners=${AGENTS_OWNER:-${repo%%/*}}
mentions=$(sed -E 's/(^| +)/\1@/g' <<< "$owners")

# Opens the issue, or comments the open one: one issue at a time, whatever the figures.
tell() {
  local title=$1 body="$2

$marker" existing
  existing=$(gh issue list -R "$repo" --state open --label needs-human --limit 100 \
    --json number,title,body |
    MARKER="$marker" node -e '
      const issues = JSON.parse(require("fs").readFileSync(0, "utf8") || "[]");
      const found = issues.find((i) => (i.body ?? "").includes(process.env.MARKER));
      if (found) console.log(found.number);
    ') || existing=""
  if [ -n "$existing" ]; then
    gh issue comment "$existing" -R "$repo" --body "**$title**

$body"
  else
    gh issue create -R "$repo" --title "$title" \
      --label chore --label zone:ci --label p1 --label needs-human --body "$body"
  fi
}

# Fails with the code, after the issue says so.
refused() {
  local code=$1 detail=$2
  echo "::error::$code: $detail"
  tell "Vercel : consommation illisible" "$mentions le contrôle hebdomadaire de la consommation Vercel n'a pas pu lire les chiffres de l'équipe : code \`$code\` ($detail).

Journal : $run_url

À regarder : le jeton \`VERCEL_TOKEN\` a-t-il accès à l'équipe (\`VERCEL_ORG_ID\`), et l'API de facturation répond-elle pour le plan Hobby ? Tant que ce n'est pas réglé, personne ne voit la consommation : la regarder à la main (Vercel → Usage). Voir docs/SETUP.md, « Consommation Vercel »." ||
    echo "::error::Could not open the issue for the owners."
  exit 1
}

now=${VERCEL_USAGE_NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}
range=$(NOW="$now" node -e '
  const to = new Date(process.env.NOW);
  const from = new Date(to.getTime() - 30 * 24 * 3600 * 1000);
  console.log(`from=${from.toISOString()}&to=${to.toISOString()}`);
')

answer=$(mktemp)
trap 'rm -f "$answer"' EXIT
# The token goes in a header and is never printed; curl -sS prints no header.
code=$(curl -sS -X GET -H "Authorization: Bearer $VERCEL_TOKEN" -o "$answer" -w '%{http_code}' \
  "https://api.vercel.com/v1/billing/charges?teamId=$VERCEL_ORG_ID&$range") || code=000
case "$code" in
  2??) ;;
  401) refused vercel_usage_unauthorized "HTTP 401, token refused" ;;
  403) refused vercel_usage_forbidden "HTTP 403, no access to the team's billing" ;;
  404 | 410) refused vercel_usage_not_found "HTTP $code, team or endpoint unknown" ;;
  400) refused vercel_usage_bad_request "HTTP 400" ;;
  *) refused vercel_usage_unavailable "HTTP $code" ;;
esac

# Prints the highest share (percent, rounded) on the first line, then one Markdown table row per
# resource; or an error code and exits 3.
report=$(RESOURCES="$resources" node - "$answer" <<'JS'
const fs = require("fs");
const lines = fs.readFileSync(process.argv[2], "utf8").split("\n").filter((l) => l.trim());
const stop = (code, detail) => {
  console.log(`${code}|${detail}`);
  process.exit(3);
};
if (lines.length === 0) stop("vercel_usage_empty", "no charge at all in the last 30 days");
const factors = {
  hours: { ms: 1 / 3600000, milliseconds: 1 / 3600000, s: 1 / 3600, sec: 1 / 3600, seconds: 1 / 3600,
    min: 1 / 60, minutes: 1 / 60, h: 1, hr: 1, hrs: 1, hours: 1 },
  gigabytes: { b: 1e-9, bytes: 1e-9, kb: 1e-6, mb: 1e-3, gb: 1, tb: 1000 },
  count: { invocations: 1, transformations: 1, images: 1, requests: 1, count: 1, units: 1 },
};
const unitOf = (unit) =>
  String(unit ?? "").trim().toLowerCase().replace(/^cpu[- ]/, "").replace(/s$/, "");
const factor = (kind, unit) => {
  const u = unitOf(unit);
  const table = factors[kind];
  return table[u] ?? table[`${u}s`];
};
const resources = process.env.RESOURCES.split("\n").map((line) => {
  const [name, pattern, kind, allowance] = line.split("|");
  return { name, pattern: new RegExp(pattern, "i"), kind, allowance: Number(allowance), used: 0 };
});
for (const line of lines) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    stop("vercel_usage_unreadable", "a line of the answer is not JSON");
  }
  if (row.ChargeCategory && row.ChargeCategory !== "Usage") continue;
  const resource = resources.find((r) => r.pattern.test(String(row.ServiceName ?? "")));
  if (!resource) continue;
  const quantity = Number(row.ConsumedQuantity);
  const f = factor(resource.kind, row.ConsumedUnit);
  if (!Number.isFinite(quantity) || f === undefined) {
    stop("vercel_usage_unreadable", `${row.ServiceName}: unit ${row.ConsumedUnit} unknown`);
  }
  resource.used += quantity * f;
}
const suffix = { hours: " h", gigabytes: " Go", count: "" };
const figure = (n, kind) => {
  const digits = kind === "count" ? 0 : n < 10 ? 2 : 1;
  const [int, dec] = (Math.round(n * 10 ** digits) / 10 ** digits).toString().split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (dec ? `${grouped},${dec}` : grouped) + suffix[kind];
};
const shares = resources.map((r) => Math.round((100 * r.used) / r.allowance));
console.log(Math.max(...shares));
resources.forEach((r, i) => {
  console.log(`| ${r.name} | ${figure(r.used, r.kind)} | ${figure(r.allowance, r.kind)} | ${shares[i]} % |`);
});
JS
) || {
  status=$?
  [ "$status" = 3 ] || refused vercel_usage_unreadable "the answer could not be read"
  refused "${report%%|*}" "${report#*|}"
}

highest=$(head -n 1 <<< "$report")
table=$(tail -n +2 <<< "$report")
echo "Vercel usage over the last 30 days (Hobby allowance), up to $now:"
sed -E 's/^\| (.*) \| (.*) \| (.*) \| (.*) \|$/\1: \2 of \3 (\4)/' <<< "$table"

if [ "$highest" -lt "$threshold" ]; then
  echo "Every resource is under $threshold % of the allowance: nothing to tell."
  exit 0
fi
echo "::warning::A resource is at $highest % of the Hobby allowance: telling the owners."
tell "Vercel : consommation à $highest %" "$mentions une ressource Vercel atteint $highest % de ce que le plan gratuit Hobby permet par mois (seuil : $threshold %). Au-delà de 100 %, Vercel peut mettre l'équipe en pause jusqu'à 30 jours, production comprise.

Consommation des 30 derniers jours (jusqu'au $now) :

| Ressource | Utilisé | Plan Hobby | Part |
|---|---|---|---|
$table

Journal : $run_url

Que faire : voir d'où vient la consommation (Vercel → Usage), puis la réduire ou décider de passer au plan Pro. Voir docs/SETUP.md, « Consommation Vercel »." ||
  { echo "::error::Could not open the issue for the owners."; exit 1; }
