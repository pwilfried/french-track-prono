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

// One FOCUS charge line of GET /v1/billing/charges, as the Vercel API documents it (JSONL, one
// row per product and day, quantities as strings).
const charge = (service: string, quantity: number, unit: string, day = "2026-12-14") =>
  JSON.stringify({
    BilledCost: "0",
    BillingAccountId: "team_abc",
    BillingCurrency: "USD",
    ChargeCategory: "Usage",
    ChargeDescription: service,
    ChargePeriodStart: `${day}T08:00:00.000Z`,
    ChargePeriodEnd: `${day}T08:00:00.000Z`,
    ConsumedQuantity: String(quantity),
    ConsumedUnit: unit,
    ServiceName: service,
    SubAccountId: "team_abc",
    x_ServiceCategory: "Vercel Functions",
  });

// A quiet month: every resource well under 60 % of the Hobby allowance.
const quiet = [
  charge("Fluid Active CPU", 1800, "Seconds", "2026-12-13"),
  charge("Fluid Active CPU", 1800, "Seconds", "2026-12-14"), // 1 h of 4 h: 25 %
  charge("Function Invocations", 120000, "Invocations"),
  charge("Fast Data Transfer", 2.5, "GB"),
  charge("Fast Origin Transfer", 512, "MB"),
  charge("Image Optimization Transformations", 40, "Transformations"),
  charge("Edge Requests", 900000, "Requests"), // not one of the watched resources
].join("\n");

// The active CPU reaches 62.5 % (2.5 h of 4 h); the rest stays low.
const busy = [
  charge("Fluid Active CPU", 1.5, "Hours", "2026-12-13"),
  charge("Fluid Active CPU", 60, "Minutes", "2026-12-14"),
  charge("Function Invocations", 120000, "Invocations"),
  charge("Fast Origin Transfer", 1, "GB"),
].join("\n");

type Issue = { number: number; title: string; body: string };

// Runs the script with a fake curl (the Vercel API: `status` and `body`) and a fake gh (`open`:
// the open issues it lists). Records each call, without headers, and the bodies gh is given.
function check({
  status = 200,
  body = quiet,
  open = [] as Issue[],
  unset,
}: { status?: number; body?: string; open?: Issue[]; unset?: string } = {}) {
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
      VERCEL_USAGE_NOW: "2026-12-21T07:00:00Z",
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
  it("does nothing on GitHub when every resource is under 60 % of the Hobby allowance", () => {
    const run = check();

    expect(run.status).toBe(0);
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([]);
    expect(run.output).toContain("Active CPU: 1 h of 4 h (25 %)");
  });

  it("reads the charges of the team over the last 30 days, the token in a header only", () => {
    const run = check();

    expect(run.calls[0]).toBe(
      "curl GET https://api.vercel.com/v1/billing/charges?teamId=team_abc&from=2026-11-21T07:00:00.000Z&to=2026-12-21T07:00:00.000Z",
    );
    expect(run.headers).toContain("Authorization: Bearer token-secret-value");
    expect(run.output).not.toContain("token-secret-value");
    // Read only: no other method than GET.
    expect(run.calls.filter((c) => c.startsWith("curl") && !c.startsWith("curl GET"))).toEqual([]);
  });

  it("opens one issue at 60 % of a resource, with the figures, the labels and the owner", () => {
    const run = check({ body: busy });

    expect(run.status).toBe(0);
    expect(run.calls.filter((c) => c.startsWith("gh"))).toEqual([
      "gh issue list",
      "gh issue create",
    ]);
    expect(run.title).toBe("Vercel : consommation à 63 %");
    expect(run.body).toContain("@alice");
    expect(run.body).toContain("| Active CPU | 2,5 h | 4 h | 63 % |");
    expect(run.body).toContain("| Function Invocations | 120 000 | 1 000 000 | 12 % |");
    expect(run.body).toContain("<!-- vercel-usage -->");
    expect(run.body).not.toContain("token-secret-value");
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
    const run = check({ body: charge("Fast Data Transfer", 3, "Parsecs") });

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
