#!/usr/bin/env bash
# Weekly check of the Vercel team's usage and spend against what the Pro plan includes (#2033,
# #2137): past it, Vercel bills on demand.
# Usage: ci/vercel-usage.sh
# Env: VERCEL_TOKEN (read from the GitHub secret, never printed), VERCEL_ORG_ID (the team);
#      GH_TOKEN (issues: write), GITHUB_REPOSITORY, GITHUB_RUN_ID, AGENTS_OWNER (owners to notify);
#      optional VERCEL_USAGE_NOW (ISO date-time, tests), VERCEL_USAGE_THRESHOLD (percent, 60).
#   1. Reads the charges of the team over the last 70 days, enough to cover the current billing
#      cycle and the one before (GET /v1/billing/charges, FOCUS JSONL, one row per product and
#      day). Read only: GET, nothing else.
#   2. On the current cycle, compares with what the plan includes: the usage cost with the monthly
#      credit, the CDN requests and data transfer with the included Flat Rate CDN capacity.
#   3. Adds up what is billed beyond the plan: usage the credit does not cover, and subscriptions
#      above the platform fee (paid seat, add-on). Also for a cycle that closed in the last 8
#      days, which no later check would see.
#   4. Money beyond the plan, or a share at the threshold or above: opens one issue, or comments
#      the open one (marker <!-- vercel-usage -->). Else nothing on GitHub.
#   On an API refusal or an answer it cannot read, the job fails with an enumerated code
#   (vercel_usage_*) and the same issue says so (« Vercel : consommation illisible »).
set -euo pipefail

# Pro plan, per billing cycle, read on https://vercel.com/docs/plans/pro-plan on 27 Dec 2026
# (docs/SETUP.md, « Consommation Vercel »): $20 platform fee, $20 of usage credit, and the
# included Flat Rate CDN tier (1 million requests, 1 TB of data transfer).
platform_fee=20
monthly_credit=20
# Flat Rate CDN capacity. Name | ServiceName pattern | kind | capacity.
resources='CDN requests|^(edge|cdn) requests$|count|1000000
Fast Data Transfer|^fast data transfer|gigabytes|1000'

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

À regarder : le jeton \`VERCEL_TOKEN\` a-t-il accès à l'équipe (\`VERCEL_ORG_ID\`), et l'API de facturation répond-elle ? Tant que ce n'est pas réglé, personne ne voit la consommation : la regarder à la main (Vercel → Usage). Voir docs/SETUP.md, « Consommation Vercel »." ||
    echo "::error::Could not open the issue for the owners."
  exit 1
}

now=${VERCEL_USAGE_NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}
range=$(NOW="$now" node -e '
  const to = new Date(process.env.NOW);
  const from = new Date(to.getTime() - 70 * 24 * 3600 * 1000);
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

# Prints the highest share of the current cycle (percent, rounded), then the amount billed beyond
# the plan (empty when none), then the sentence that details it, then one Markdown table row per
# watched figure; or an error code and exits 3.
report=$(RESOURCES="$resources" NOW="$now" CREDIT="$monthly_credit" FEE="$platform_fee" \
  node - "$answer" <<'JS'
const fs = require("fs");
const lines = fs.readFileSync(process.argv[2], "utf8").split("\n").filter((l) => l.trim());
const stop = (code, detail) => {
  console.log(`${code}|${detail}`);
  process.exit(3);
};
if (lines.length === 0) stop("vercel_usage_empty", "no charge at all in the last 70 days");
const factors = {
  gigabytes: { b: 1e-9, bytes: 1e-9, kb: 1e-6, mb: 1e-3, gb: 1, tb: 1000 },
  count: { requests: 1, count: 1, units: 1 },
};
const factor = (kind, unit) => {
  const u = String(unit ?? "").trim().toLowerCase().replace(/s$/, "");
  const table = factors[kind];
  return table[u] ?? table[`${u}s`];
};
const resources = process.env.RESOURCES.split("\n").map((line) => {
  // The pattern may hold a "|": the name is first, the kind and the capacity are last.
  const parts = line.split("|");
  const [name, kind, capacity] = [parts[0], parts.at(-2), parts.at(-1)];
  const pattern = new RegExp(parts.slice(1, -2).join("|"), "i");
  return { name, pattern, kind, capacity: Number(capacity), used: 0 };
});
const now = Date.parse(process.env.NOW);
const newCycle = (end) => ({ end, credit: 0, billed: 0, subscriptions: 0 });
const current = newCycle();
// The cycle that closed in the last 8 days (a weekly check, plus a late run).
let closed;
for (const line of lines) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    stop("vercel_usage_unreadable", "a line of the answer is not JSON");
  }
  const usage = row.ChargeCategory === "Usage";
  if (!usage && row.ChargeCategory !== "Purchase") continue; // taxes, credits, adjustments
  const amount = (field) => {
    const value = row[field] === null ? NaN : Number(row[field]);
    if (!Number.isFinite(value)) {
      stop("vercel_usage_unreadable", `${row.ServiceName}: no ${field}`);
    }
    return value;
  };
  const end = Date.parse(row.BillingPeriodEnd);
  if (!Number.isFinite(end)) {
    stop("vercel_usage_unreadable", `${row.ServiceName}: no BillingPeriodEnd`);
  }
  let cycle = current;
  if (end <= now) {
    if (end <= now - 8 * 24 * 3600 * 1000) continue;
    cycle = closed ??= newCycle(row.BillingPeriodEnd);
  }
  if (!usage) {
    cycle.subscriptions += amount("BilledCost");
    continue;
  }
  cycle.credit += amount("EffectiveCost"); // before the credit
  cycle.billed += amount("BilledCost"); // not covered by it
  const resource = resources.find((r) => r.pattern.test(String(row.ServiceName ?? "")));
  if (!resource || cycle !== current) continue;
  const quantity = Number(row.ConsumedQuantity);
  const f = factor(resource.kind, row.ConsumedUnit);
  if (!Number.isFinite(quantity) || f === undefined) {
    stop("vercel_usage_unreadable", `${row.ServiceName}: unit ${row.ConsumedUnit} unknown`);
  }
  resource.used += quantity * f;
}
const grouped = (text) => {
  const [int, dec] = text.split(".");
  const spaced = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return dec ? `${spaced},${dec}` : spaced;
};
const money = (n) => `${grouped(n.toFixed(2))} $`;
const figure = (n, kind) => {
  const digits = kind === "count" ? 0 : n < 10 ? 2 : 1;
  const text = grouped((Math.round(n * 10 ** digits) / 10 ** digits).toString());
  return kind === "gigabytes" ? `${text} Go` : text;
};
const share = (used, included) => Math.round((100 * used) / included);
const credit = Number(process.env.CREDIT);
const rows = [
  ["Monthly credit", money(current.credit), money(credit), share(current.credit, credit)],
  ...resources.map((r) => [
    r.name,
    figure(r.used, r.kind),
    figure(r.capacity, r.kind),
    share(r.used, r.capacity),
  ]),
];
let beyond = 0;
const details = [];
const cycles = [
  [current, "période de facturation en cours"],
  [closed, `période de facturation close le ${closed?.end.slice(0, 10)}`],
];
for (const [cycle, label] of cycles) {
  if (!cycle) continue;
  const cents = (n) => Math.max(0, Math.round(n * 100) / 100);
  const usage = cents(cycle.billed);
  const extra = cents(cycle.subscriptions - Number(process.env.FEE));
  const parts = [];
  if (usage) parts.push(`${money(usage)} d'usage au-delà du crédit`);
  if (extra) parts.push(`${money(extra)} d'abonnements en plus (place payante ou option)`);
  if (parts.length) details.push(`${label} : ${parts.join(" et ")}`);
  beyond += usage + extra;
}
console.log(Math.max(...rows.map((r) => r[3])));
console.log(beyond ? money(beyond) : "");
console.log(details.join(" ; "));
for (const [name, used, included, percent] of rows) {
  console.log(`| ${name} | ${used} | ${included} | ${percent} % |`);
}
JS
) || {
  status=$?
  [ "$status" = 3 ] || refused vercel_usage_unreadable "the answer could not be read"
  refused "${report%%|*}" "${report#*|}"
}

highest=$(sed -n 1p <<< "$report")
beyond=$(sed -n 2p <<< "$report")
details=$(sed -n 3p <<< "$report")
table=$(tail -n +4 <<< "$report")
echo "Vercel usage of the current billing cycle (Pro plan), up to $now:"
sed -E 's/^\| (.*) \| (.*) \| (.*) \| (.*) \|$/\1: \2 of \3 (\4)/' <<< "$table"
echo "Billed beyond the plan: ${beyond:-0,00 \$}"

if [ -n "$beyond" ]; then
  title="Vercel : dépense au-delà du plan Pro ($beyond)"
  lead="Vercel facture une dépense au-delà du plan Pro ($details)."
elif [ "$highest" -ge "$threshold" ]; then
  title="Vercel : consommation à $highest %"
  lead="la consommation Vercel atteint $highest % de ce que le plan Pro inclut par période de facturation (seuil : $threshold %). Au-delà du crédit, l'usage est facturé à la demande."
else
  echo "Under $threshold % of what the plan includes, nothing billed beyond it: nothing to tell."
  exit 0
fi
echo "::warning::$title: telling the owners."
tell "$title" "$mentions $lead

Période de facturation en cours (jusqu'au $now) :

| Ressource | Utilisé | Inclus dans Pro | Part |
|---|---|---|---|
$table

Le crédit mensuel paie l'usage ; les requêtes et le transfert comptent dans le Flat Rate CDN inclus (s'il est activé, sinon ils sont payés par le crédit).

Journal : $run_url

Que faire : voir d'où vient la consommation (Vercel → Usage), puis la réduire ou accepter la dépense. Le plafond se règle dans Vercel → Settings → Billing → Spend Management. Voir docs/SETUP.md, « Consommation Vercel »." ||
  { echo "::error::Could not open the issue for the owners."; exit 1; }
