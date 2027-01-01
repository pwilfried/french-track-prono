import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { createSupabaseStartListRepository } from "./start-list-repository";

/** A client whose tables answer like PostgREST: at most 1 000 rows a request, `range` pages. */
function pagedClient(tables: Record<string, object[]>, requests: string[]): SupabaseClient {
  const CAP = 1000;
  const from = (table: string) => {
    let start = 0;
    let end = CAP - 1;
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      range: (a: number, b: number) => {
        start = a;
        end = b;
        return builder;
      },
      returns: () => builder,
      maybeSingle: async () => ({ data: { competition_id: "c1" }, error: null }),
      then: (resolve: (value: unknown) => unknown) => {
        requests.push(`${table} ${start}-${end}`);
        const rows = tables[table] ?? [];
        resolve({ data: rows.slice(start, Math.min(end, start + CAP - 1) + 1), error: null });
      },
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient;
}

describe("Supabase start list repository candidates", () => {
  it("reads every athlete past the 1 000 rows cap of PostgREST", async () => {
    const athletes = Array.from({ length: 2500 }, (_, i) => ({
      id: `a${i}`,
      name: `Athlete ${i}`,
      country_code: "FRA",
      athlete_disciplines: i === 2400 ? [{ discipline: "400 m haies", is_primary: true }] : [],
      athlete_name_variants: [],
    }));
    const requests: string[] = [];
    const repository = createSupabaseStartListRepository(
      pagedClient({ athletes, competition_athletes: [{ athlete_id: "a5" }] }, requests),
    );

    const candidates = await repository.candidates("M", "400 m haies", "e1");

    expect(candidates).toHaveLength(2500);
    expect(candidates.find((c) => c.athleteId === "a2400")).toMatchObject({
      fit: "primary",
      entered: false,
    });
    expect(candidates.find((c) => c.athleteId === "a5")?.entered).toBe(true);
    expect(requests.filter((r) => r.startsWith("athletes"))).toHaveLength(3);
  });
});
