import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const script = resolve("ci/preprod/e2e-local.sh");
const ref = "preprodref";
const serviceRole = "service-role-secret";

const executable = (path: string, body: string) => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};

// Runs the script with a fake npm (the build), a fake npx (next start, playwright) and a fake curl
// (the server's answer and the Management API). Each call is recorded in `calls`.
function run(env: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "e2e-local-"));
  const slowFile = join(root, "preprod-db-slow");
  const refusedFile = join(root, "preprod-db-refused");
  const bin = join(root, "bin");
  mkdirSync(bin);
  const calls = join(root, "calls");
  writeFileSync(calls, "");
  executable(join(bin, "npm"), `echo "npm $*" >> "${calls}"`);
  executable(
    join(bin, "npx"),
    `if [ "$1" = next ]; then echo "next $*" >> "${calls}"; exec sleep 30; fi
echo "playwright $* base=$E2E_BASE_URL anon=$NEXT_PUBLIC_SUPABASE_ANON_KEY site=$NEXT_PUBLIC_SITE_URL bypass=\${VERCEL_AUTOMATION_BYPASS_SECRET:-none} flush=\${PUBLIC_CACHE_FLUSH_URL:-none}" >> "${calls}"
exit \${PLAYWRIGHT_EXIT:-0}`,
  );
  executable(
    join(bin, "curl"),
    `for a in "$@"; do
  case "$a" in
    https://api.supabase.com/*/database/query) echo "probe" >> "${calls}"; cat > /dev/null; if [ -n "\${PROBE_STATUS:-}" ]; then printf '\\n%s' "$PROBE_STATUS"; exit 22; fi; printf '%s' '[{"startup_timeouts":'\${PROBE_TIMEOUTS:-0}'}]'; exit 0 ;;
    https://api.supabase.com/*) echo "api $a" >> "${calls}"; printf '%s' '[{"name":"service_role","api_key":"${serviceRole}"},{"name":"anon","api_key":"anon-from-api"}]'; exit 0 ;;
  esac
done
echo "curl \${@: -1}" >> "${calls}"
printf 200`,
  );
  const inherited = { ...process.env };
  for (const name of Object.keys(inherited)) {
    if (/^(NEXT_PUBLIC_|SUPABASE_|E2E_|VERCEL_|PUBLIC_CACHE|GITHUB_)/.test(name))
      delete inherited[name];
  }
  const result = spawnSync("bash", [script, "e2e/a.spec.ts:3", "--reporter=list"], {
    encoding: "utf8",
    timeout: 20_000,
    env: {
      ...inherited,
      PATH: `${bin}:${process.env.PATH}`,
      PREPROD_PROJECT_REF: ref,
      SUPABASE_PROJECT_REF: ref,
      SUPABASE_ACCESS_TOKEN: "token",
      NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
      SUPABASE_SERVICE_ROLE_KEY: serviceRole,
      PUBLIC_CACHE_FLUSH_SECRET: "flush",
      // What the old pass targeted: the script never passes it on.
      E2E_BASE_URL: "https://french-track-preprod.vercel.app",
      VERCEL_AUTOMATION_BYPASS_SECRET: "bypass",
      PREPROD_DB_SLOW_FILE: slowFile,
      PREPROD_DB_REFUSED_FILE: refusedFile,
      PROBE_WAIT: "0",
      ...env,
    },
  });
  return {
    status: result.status,
    output: result.stdout + result.stderr,
    calls: readFileSync(calls, "utf8").trim().split("\n").filter(Boolean),
    slow: existsSync(slowFile),
    refused: existsSync(refusedFile),
  };
}

describe("ci/preprod/e2e-local.sh", () => {
  it("builds the app, serves it on localhost and runs the tests against it, not the Vercel pre-production", () => {
    const { status, calls, output } = run();

    expect(status, output).toBe(0);
    expect(calls).toContain("npm run build");
    expect(calls).toContain("next next start -H localhost -p 3000");
    const playwright = calls.find((c) => c.startsWith("playwright"));
    expect(playwright).toContain("playwright test e2e/a.spec.ts:3 --reporter=list");
    expect(playwright).toContain("base=http://localhost:3000 ");
    expect(playwright).toContain("site=http://localhost:3000 ");
    expect(calls.join("\n")).not.toContain("vercel.app");
  });

  it("sends nothing of Vercel's to the local server", () => {
    const playwright = run().calls.find((c) => c.startsWith("playwright"));

    expect(playwright).toContain("bypass=none");
    expect(playwright).toContain("flush=none");
  });

  it("reads only the anon key from the Management API when no anon secret is set", () => {
    const { calls } = run();

    expect(calls).toContain(`api https://api.supabase.com/v1/projects/${ref}/api-keys`);
    expect(calls.find((c) => c.startsWith("playwright"))).toContain("anon=anon-from-api ");
  });

  it("uses the anon secret when it is set", () => {
    const { calls } = run({ SUPABASE_ANON_KEY: "anon-secret" });

    expect(calls.some((c) => c.startsWith("api "))).toBe(false);
    expect(calls.find((c) => c.startsWith("playwright"))).toContain("anon=anon-secret ");
  });

  it("probes the database before the build (#2084)", () => {
    const { status, calls, slow } = run();

    expect(status).toBe(0);
    expect(calls.indexOf("probe")).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("probe")).toBeLessThan(calls.indexOf("npm run build"));
    expect(slow).toBe(false);
  });

  it("builds and tests nothing on a starved database, and leaves the marker for the report", () => {
    const { status, calls, slow, output } = run({ PROBE_TIMEOUTS: "3" });

    expect(status).toBe(1);
    expect(output).toContain("::error title=preprod-db-slow::");
    expect(output).toContain("3 pg_cron job(s) failed to start");
    expect(calls).not.toContain("npm run build");
    expect(calls.some((c) => c.startsWith("playwright"))).toBe(false);
    expect(slow).toBe(true);
  });

  it("stops on a refused token before it reads the anon key, without the slow marker (#2723)", () => {
    const { status, calls, slow, refused } = run({ PROBE_STATUS: "401" });

    expect(status).toBe(1);
    expect(calls).toEqual(["probe"]);
    expect(slow).toBe(false);
    expect(refused).toBe(true);
  });

  it("exits with the status of the tests", () => {
    expect(run({ PLAYWRIGHT_EXIT: "1" }).status).toBe(1);
  });

  it("refuses another Supabase project than the pre-production one", () => {
    const { status, calls } = run({ NEXT_PUBLIC_SUPABASE_URL: "https://prodref.supabase.co" });

    expect(status).toBe(1);
    expect(calls).toEqual([]);
  });

  it("refuses the service_role key in a variable that reaches the browser", () => {
    const { status, calls, output } = run({ NEXT_PUBLIC_LEAK: serviceRole });

    expect(status).toBe(1);
    expect(output).toContain("NEXT_PUBLIC_LEAK holds the service_role key");
    expect(output).not.toContain(serviceRole);
    expect(calls.filter((c) => !c.startsWith("api "))).toEqual(["probe"]);
  });

  it("refuses the service_role key given as the anon key", () => {
    const { status, calls } = run({ SUPABASE_ANON_KEY: serviceRole });

    expect(status).toBe(1);
    expect(calls).toEqual(["probe"]);
  });
});
