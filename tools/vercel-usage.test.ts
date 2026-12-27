import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const script = resolve("ci/vercel-usage.sh");
const executable = (path: string, body: string) => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};

// The billing cycle of the check's date (2026-12-21), and the one before it.
const cycle = { start: "2026-12-05T08:00:00.000Z", end: "2027-01-05T08:00:00.000Z" };
const lastCycle = { start: "2026-11-05T08:00:00.000Z", end: "2026-12-05T08:00:00.000Z" };

type Line = {
  service: string;
  quantity?: number;
  unit?: string;
  /** Cost before the monthly credit (USD). */
  cost?: number;
  /** Part of it the credit does not cover (USD). */
  billed?: number;
  category?: string;
  period?: typeof cycle;
};

// One FOCUS charge line of GET /v1/billing/charges, as the Vercel API documents it (JSONL, one
// row per product and day).
const charge = ({
  service,
  quantity,
  unit,
  cost = 0,
  billed = 0,
  category = "Usage",
  period = cycle,
}: Line) =>
  JSON.stringify({
    BilledCost: billed,
    BillingAccountId: "team_abc",
    BillingCurrency: "USD",
    BillingPeriodStart: period.start,
    BillingPeriodEnd: period.end,
    ChargeCategory: category,
    ChargeDescription: service,
    ConsumedQuantity: quantity ?? null,
    ConsumedUnit: unit ?? null,
    EffectiveCost: cost,
    ServiceName: service,
    SubAccountId: "team_abc",
  });

const platformFee = charge({ service: "Pro", category: "Purchase", cost: 20, billed: 20 });
const cpu = (cost: number, billed = 0, period = cycle) =>
  charge({ service: "Fluid Active CPU", quantity: 3, unit: "Hours", cost, billed, period });
const requests = (quantity: number, period = cycle) =>
  charge({ service: "Edge Requests", quantity, unit: "Requests", period });
const transfer = (quantity: number, unit = "GB") =>
  charge({ service: "Fast Data Transfer", quantity, unit });
const month = (...lines: string[]) => [platformFee, ...lines].join("\n");

// A quiet cycle: $5 of the $20 credit, the CDN far under its capacity.
const quiet = month(cpu(3), cpu(2), requests(150000), requests(50000), transfer(2500, "MB"));

// $12.60 of usage: 63 % of the credit.
const busy = month(cpu(10), cpu(2.6), requests(120000));

type Issue = { number: number; title: string; body: string };

// Runs the script with a fake curl (the Vercel API: `status` and `body`) and a fake gh (`open`:
// the open issues it lists). Records each call, without headers, and the bodies gh is given.
function check({
  status = 200,
  body = quiet,
  open = [] as Issue[],
  unset,
  now = "2026-12-21T07:00:00Z",
}: { status?: number; body?: string; open?: Issue[]; unset?: string; now?: string } = {}) {
  const root = mkdtempSync(join(tmpdir(), "vercel-usage-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  const calls = join(root, "calls");
  writeFileSync(calls, "");
  writeFileSync(join(root, "answer"), body);
  writeFileSync(join(root, "open.json"), JSON.stringify(open));
  executable(
    join(bin, "curl"),
    `method=GET; out=""; url=""; headers=""
while [ $# -gt 0 ]; do
  case "$1" in
    -X) method=$2; shift ;;
    -o) out=$2; shift ;;
    -H) headers="$headers|$2"; shift ;;
    -w) shift ;;
    -*) ;;
    *) url=$1 ;;
  esac
  shift
done
echo "curl $method $url" >> "${calls}"
printf '%s' "$headers" > "${root}/headers"
cp "${root}/answer" "$out"
printf '%s' "$API_STATUS"`,
  );
  executable(
    join(bin, "gh"),
    `echo "gh $1 $2" >> "${calls}"
if [ "$1 $2" = "issue list" ]; then cat "${root}/open.json"; exit 0; fi
prev=""
for arg in "$@"; do
  case "$prev" in
    --title) printf '%s' "$arg" > "${root}/title" ;;
    --body) printf '%s' "$arg" > "${root}/body" ;;
    --label) echo "$arg" >> "${root}/labels" ;;
  esac
  prev=$arg
done
[ "$1 $2" = "issue create" ] && echo "https://github.com/owner/repo/issues/7"
exit 0`,
  );
  const run = spawnSync("bash", [script], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      API_STATUS: String(status),
      VERCEL_TOKEN: "token-secret-value",
      VERCEL_ORG_ID: "team_abc",
      GH_TOKEN: "x",
      GITHUB_REPOSITORY: "owner/repo",
      GITHUB_RUN_ID: "99",
      AGENTS_OWNER: "alice",
      VERCEL_USAGE_NOW: now,
      ...(unset ? { [unset]: "" } : {}),
    },
  });
  const read = (name: string) => {
    try {
      return readFileSync(join(root, name), "utf8");
    } catch {
      return "";
    }
  };
  return {
    status: run.status,
    output: run.stdout + run.stderr,
    calls: read("calls").trim().split("\n").filter(Boolean),
    headers: read("headers"),
    title: read("title"),
    body: read("body"),
    labels: read("labels").trim().split("\n").filter(Boolean),
  };
}

describe("ci/vercel-usage.sh", () => {
  it("does nothing on GitHub under 60 % of what the Pro plan includes, with no extra spend", () => {
    const run = check();

    expect(run.status).toBe(0);
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([]);
    expect(run.output).toContain("Monthly credit: 5,00 $ of 20,00 $ (25 %)");
    expect(run.output).toContain("CDN requests: 200 000 of 1 000 000 (20 %)");
    expect(run.output).toContain("Fast Data Transfer: 2,5 Go of 1 000 Go (0 %)");
    expect(run.output).toContain("Billed beyond the plan: 0,00 $");
  });

  it("reads the charges of the team over the last 70 days, the token in a header only", () => {
    const run = check();

    expect(run.calls[0]).toBe(
      "curl GET https://api.vercel.com/v1/billing/charges?teamId=team_abc&from=2026-10-12T07:00:00.000Z&to=2026-12-21T07:00:00.000Z",
    );
    expect(run.headers).toContain("Authorization: Bearer token-secret-value");
    expect(run.output).not.toContain("token-secret-value");
    // Read only: no other method than GET.
    expect(run.calls.filter((c) => c.startsWith("curl") && !c.startsWith("curl GET"))).toEqual([]);
  });

  it("opens one issue at 60 % of the credit, with the figures, the labels and the owner", () => {
    const run = check({ body: busy });

    expect(run.status).toBe(0);
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([
      "gh issue list",
      "gh issue create",
    ]);
    expect(run.title).toBe("Vercel : consommation à 63 %");
    expect(run.body).toContain("@alice");
    expect(run.body).toContain("| Monthly credit | 12,60 $ | 20,00 $ | 63 % |");
    expect(run.body).toContain("| CDN requests | 120 000 | 1 000 000 | 12 % |");
    expect(run.body).toContain("Spend Management");
    expect(run.body).toContain("<!-- vercel-usage -->");
    expect(run.body).not.toContain("token-secret-value");
  });

  it("counts the current billing cycle only", () => {
    const run = check({ body: month(cpu(3), cpu(19, 0, lastCycle)) });

    expect(run.output).toContain("Monthly credit: 3,00 $ of 20,00 $ (15 %)");
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([]);
  });

  it("reports usage billed beyond the credit", () => {
    const run = check({ body: month(cpu(18), cpu(5.4, 3.4)) });

    expect(run.title).toBe("Vercel : dépense au-delà du plan Pro (3,40 $)");
    expect(run.body).toContain("| Monthly credit | 23,40 $ | 20,00 $ | 117 % |");
    expect(run.body).toContain("3,40 $ d'usage");
  });

  it("reports a paid seat or add-on on top of the platform fee", () => {
    const seat = charge({ service: "Team seat", category: "Purchase", cost: 20, billed: 20 });
    const run = check({ body: month(cpu(1), seat) });

    expect(run.title).toBe("Vercel : dépense au-delà du plan Pro (20,00 $)");
    expect(run.body).toContain("20,00 $ d'abonnements");
  });

  it("ignores taxes", () => {
    const tax = charge({ service: "VAT", category: "Tax", cost: 4, billed: 4 });
    const run = check({ body: month(cpu(1), tax) });

    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([]);
  });

  it("warns at 60 % of the CDN capacity the plan includes", () => {
    const run = check({ body: month(requests(700000)) });

    expect(run.title).toBe("Vercel : consommation à 70 %");
  });

  it("still reports what the cycle that ended since the last check spent beyond the plan", () => {
    const run = check({
      body: month(cpu(1), cpu(22, 2, lastCycle)),
      now: "2026-12-07T07:00:00Z",
    });

    expect(run.title).toBe("Vercel : dépense au-delà du plan Pro (2,00 $)");
    expect(run.body).toContain("période de facturation close");
  });

  it("forgets a cycle that ended more than 8 days ago", () => {
    const run = check({ body: month(cpu(1), cpu(22, 2, lastCycle)) });

    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([]);
  });

  it("gives the labels chore, zone:ci, p1 and needs-human to the issue", () => {
    const run = check({ body: busy });

    expect(run.labels).toEqual(["chore", "zone:ci", "p1", "needs-human"]);
  });

  it("comments the open issue on a second run instead of opening another one", () => {
    const run = check({
      body: busy,
      open: [
        { number: 3, title: "Something else", body: "unrelated" },
        { number: 5, title: "Vercel : consommation à 61 %", body: "…\n<!-- vercel-usage -->" },
      ],
    });

    expect(run.status).toBe(0);
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([
      "gh issue list",
      "gh issue comment",
    ]);
    expect(run.body).toContain("63 %");
  });

  it.each([
    [401, "vercel_usage_unauthorized"],
    [403, "vercel_usage_forbidden"],
    [404, "vercel_usage_not_found"],
    [503, "vercel_usage_unavailable"],
  ])("fails with its code when the API answers HTTP %i, and the issue says so", (status, code) => {
    const run = check({ status, body: '{"error":{"code":"forbidden","message":"No access"}}' });

    expect(run.status).not.toBe(0);
    expect(run.output).toContain(`::error::${code}`);
    expect(run.output).not.toContain("token-secret-value");
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([
      "gh issue list",
      "gh issue create",
    ]);
    expect(run.title).toBe("Vercel : consommation illisible");
    expect(run.body).toContain(code);
  });

  it("fails with its code when the API answers no charge at all (plan without usage data)", () => {
    const run = check({ body: "" });

    expect(run.status).not.toBe(0);
    expect(run.output).toContain("::error::vercel_usage_empty");
  });

  it("fails with its code on a unit it does not know, rather than guess", () => {
    const run = check({ body: transfer(3, "Parsecs") });

    expect(run.status).not.toBe(0);
    expect(run.output).toContain("::error::vercel_usage_unreadable");
  });

  it("fails with its code on a charge without a cost, rather than count it as free", () => {
    const run = check({ body: platformFee.replace('"BilledCost":20,', "") });

    expect(run.status).not.toBe(0);
    expect(run.output).toContain("::error::vercel_usage_unreadable");
  });

  it("fails before any call when the token or the team is missing", () => {
    const run = check({ unset: "VERCEL_TOKEN" });

    expect(run.status).not.toBe(0);
    expect(run.output).toContain("::error::vercel_usage_missing_env");
    expect(run.calls).toEqual([]);
  });
});
