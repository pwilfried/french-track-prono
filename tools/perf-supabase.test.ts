import { afterEach, describe, expect, it, vi } from "vitest";

import { requestsIn } from "../perf/supabase";
import { PREPROD_PROJECT_REF } from "../src/infra/contract/database";

const window = { start: "2026-12-19T17:00:00.000Z", end: "2026-12-19T17:01:00.000Z" };

function answer(body: unknown, status = 200) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("perf Supabase log read", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("reads the gateway log of pre-production through the analytics logs endpoint", async () => {
    vi.stubEnv("SUPABASE_ACCESS_TOKEN", "token");
    vi.stubEnv("SUPABASE_PROJECT_REF", PREPROD_PROJECT_REF);
    const fetch = answer({
      result: [
        { path: "/rest/v1/events", n: 3 },
        { path: "/auth/v1/user", n: "2" },
      ],
    });

    const logged = await requestsIn(window);

    expect(logged).toEqual({
      count: 5,
      paths: [
        { path: "/rest/v1/events", n: 3 },
        { path: "/auth/v1/user", n: 2 },
      ],
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe(`/v1/projects/${PREPROD_PROJECT_REF}/analytics/endpoints/logs`);
    expect(parsed.searchParams.get("iso_timestamp_start")).toBe(window.start);
    expect(parsed.searchParams.get("iso_timestamp_end")).toBe(window.end);
    expect(parsed.searchParams.get("sql")).toMatch(/^select\b[\s\S]*\bfrom edge_logs\b/);
    expect(init.method ?? "GET").toBe("GET");
  });

  it("answers null when the log endpoint refuses, so the report says n/d", async () => {
    vi.stubEnv("SUPABASE_ACCESS_TOKEN", "token");
    vi.stubEnv("SUPABASE_PROJECT_REF", PREPROD_PROJECT_REF);
    answer({ message: "gone" }, 410);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await requestsIn(window)).toBeNull();
  });

  it("refuses a project that is not pre-production without calling the API", async () => {
    vi.stubEnv("SUPABASE_ACCESS_TOKEN", "token");
    vi.stubEnv("SUPABASE_PROJECT_REF", "abcdefghijklmnopqrst");
    const fetch = answer({ result: [] });

    expect(await requestsIn(window)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
