import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { createSupabaseAthleteAdminRepository } from "./athlete-admin-repository";

/** An API that holds `rows` under every address, a page at a time when the request asks for one. */
function repositoryOn(rows: unknown[]) {
  const paths: string[] = [];
  const client = createClient("http://api.test", "key", {
    global: {
      fetch: async (address) => {
        const url = new URL(String(address));
        paths.push(url.pathname);
        const from = Number(url.searchParams.get("offset") ?? 0);
        const limit = Number(url.searchParams.get("limit") ?? rows.length);
        return Response.json(rows.slice(from, from + limit));
      },
    },
  });
  return { repository: createSupabaseAthleteAdminRepository(client), paths };
}

describe("reading the whole catalogue to price it (#2653)", () => {
  it("reads 1,600 athletes past the 1,000 rows of one answer, in a few requests", async () => {
    const { repository, paths } = repositoryOn(
      Array.from({ length: 1600 }, (_, i) => ({
        id: `${i}`,
        athlete_disciplines: [],
        athlete_records: [],
      })),
    );

    const files = await repository.pricingFiles();

    expect(new Set(files.map((f) => f.athleteId)).size).toBe(1600);
    expect(paths.length).toBeLessThanOrEqual(3);
  });

  it("reads the participation of every athlete in one request, whatever the number of rows", async () => {
    // Each request computes it for the whole catalogue: a page at a time, 10,000 rows took 5 s.
    const row = { athlete_id: "a", races: 1, scheduled: 2 };
    const { repository, paths } = repositoryOn(
      Array.from({ length: 2500 }, (_, season) => ({ ...row, season })),
    );

    const participation = await repository.participation(null);

    expect(participation).toHaveLength(2500);
    expect(participation[7]).toEqual({ athleteId: "a", season: 7, races: 1, scheduled: 2 });
    expect(paths).toHaveLength(1);
  });
});
