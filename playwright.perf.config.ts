import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

/**
 * Speed of the main pages on pre-production (#1852, docs/performance.md): run by hand, never in the
 * CI of a PR, never against production. E2E_BASE_URL is the pre-production address; with
 * SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF, a test player is made
 * and the pages behind the sign-in, the request counts and the advisors are measured too.
 */
const baseURL = process.env.E2E_BASE_URL ?? "https://french-track-preprod.vercel.app";
process.env.E2E_BASE_URL = baseURL;
if (!/^https?:\/\/(localhost|[^/]*preprod[^/]*)(:\d+)?(\/|$)/.test(baseURL)) {
  throw new Error(`refusing to measure ${baseURL}: pre-production only (#1852)`);
}

const bypassState = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  ? join(tmpdir(), "french-track-perf-vercel-bypass.json")
  : undefined;

export default defineConfig({
  testDir: "perf",
  retries: 0,
  workers: 1,
  timeout: 45 * 60_000,
  globalSetup: ["./e2e/vercel-bypass.ts"],
  reporter: "list",
  use: { baseURL, ...devices["Pixel 7"], storageState: bypassState },
});
