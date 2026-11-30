import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { resultBacklogContract } from "./contract/result-backlog.contract";
import {
  createInMemoryResultBacklog,
  createPublicSupabaseClient,
  createSupabaseResultBacklog,
} from "./index";

resultBacklogContract("in-memory fake", async () => {
  const store = createInMemoryResultBacklog();
  const tag = crypto.randomUUID().slice(0, 8);
  const competitions = [0, 1].map((n) => ({ slug: `backlog-${n}-${tag}`, name: `Meeting ${n}` }));
  let count = 0;
  return {
    reader: store.reader(),
    competitions,
    async addEvent(competition, hoursAgo) {
      const id = `e${++count}`;
      const at = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
      store.add({
        id,
        slug: id,
        discipline: "100 m",
        gender: "F",
        startsAt: at,
        lockAt: at,
        isFeatured: false,
        status: "upcoming",
        round: "final",
        competitionSlug: competitions[competition]!.slug,
        competitionName: competitions[competition]!.name,
      });
      return id;
    },
    async enterResult(eventId) {
      store.enterResult(eventId);
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  resultBacklogContract("Supabase (local)", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const competitions = [0, 1].map((n) => ({
      slug: `backlog-${n}-${tag}`,
      name: `Meeting ${n} ${tag}`,
    }));
    for (const c of competitions) {
      sql(`insert into competitions (slug, name, starts_on, ends_on)
           values ('${c.slug}', '${c.name}', current_date - 2, current_date + 1)`);
    }
    const athlete = sql(`insert into athletes (slug, name, country_code, gender)
      values ('backlog-${tag}', 'Retard ${tag}', 'FRA', 'F') returning id`);
    let count = 0;
    return {
      reader: createSupabaseResultBacklog(createPublicSupabaseClient()),
      competitions,
      async addEvent(competition, hoursAgo) {
        const at = `now() - interval '${hoursAgo} hours'`;
        return sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
          select id, 'backlog-${tag}-${++count}', '100 m', 'F', ${at}, ${at}
          from competitions where slug = '${competitions[competition]!.slug}' returning id`);
      },
      async enterResult(eventId) {
        sql(`insert into entries (event_id, athlete_id) values ('${eventId}', '${athlete}')`);
        sql(
          `insert into results (event_id, athlete_id, rank) values ('${eventId}', '${athlete}', 1)`,
        );
      },
    };
  });
} else {
  describe("Supabase result backlog", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
