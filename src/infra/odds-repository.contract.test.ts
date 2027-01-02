import { describe, it } from "vitest";

import { seedAthletes, sql } from "./contract/database";
import { oddsRepositoryContract } from "./contract/odds-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryOddsStore, createSupabaseOddsRepository } from "./index";

oddsRepositoryContract("in-memory fake", async () => {
  const startList = ["a", "b", "c", "d", "e", "f"];
  const marks = [{ athleteId: "a", pr: "10.65", sb: null }];
  const store = createInMemoryOddsStore([
    { eventId: "open", startList, locked: false, marks },
    { eventId: "locked", startList, locked: true, marks },
    {
      eventId: "indoor",
      startList: ["a", "b"],
      locked: false,
      marks: [
        { athleteId: "a", pr: "10.65", sb: null },
        { athleteId: "b", pr: null, sb: "10.90" },
      ],
    },
  ]);
  return {
    openEventId: "open",
    lockedEventId: "locked",
    startList,
    withPr: { athleteId: "a", pr: "10.65" },
    indoor: {
      eventId: "indoor",
      both: { athleteId: "b", sb: "10.90" },
      outdoorOnly: { athleteId: "a", pr: "10.65" },
    },
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  oddsRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const tag = crypto.randomUUID().slice(0, 8);
    // An invented athlete with a PR of her own, so no seed record changes.
    const invented = sql(`insert into athletes (slug, name, country_code, gender)
      values ('odds-${tag}', 'Inventée ${tag}', 'FRA', 'F') returning id`);
    const ids = [
      invented,
      ...sql(`select string_agg(id::text, ',' order by id) from (${seedAthletes} limit 5) a`).split(
        ",",
      ),
    ];
    const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('odds-${tag}', 'Odds ${tag}', current_date, current_date + 1) returning id`);
    const event = (slug: string, lock: string) =>
      sql(`with e as (
          insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
          values ('${competition}', '${slug}', '100 m', 'F', now() + interval '1 day', ${lock}) returning id
        ), s as (insert into entries (event_id, athlete_id) select e.id, a::uuid from e, unnest(array['${ids.join("','")}']) a)
        select id from e`);
    const openEventId = event(`odds-${tag}-open`, "now() + interval '1 hour'");
    const lockedEventId = event(`odds-${tag}-locked`, "now() - interval '1 hour'");
    sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value)
      values ('${invented}', '100 m', 'pr', '10.10', 10.10)`);
    // At an indoor competition: her, and another invented athlete with marks on both surfaces.
    const both = sql(`insert into athletes (slug, name, country_code, gender)
      values ('odds-in-${tag}', 'Inventée Salle ${tag}', 'FRA', 'F') returning id`);
    sql(`insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value) values
      ('${both}', '100 m', 'pr', 'outdoor', '10.50', 10.50),
      ('${both}', '100 m', 'sb', 'indoor', '10.90', 10.90)`);
    const indoorEventId = sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on, venue)
        values ('odds-in-${tag}', 'Odds salle ${tag}', current_date, current_date + 1, 'indoor')
        returning id
      ), e as (
        insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select id, 'odds-${tag}-indoor', '100 m', 'F', now() + interval '1 day', now() + interval '1 hour'
        from c returning id
      ), s as (insert into entries (event_id, athlete_id)
        select e.id, a::uuid from e, unnest(array['${invented}', '${both}']) a)
      select id from e`);
    return {
      openEventId,
      lockedEventId,
      startList: ids,
      withPr: { athleteId: invented, pr: "10.10" },
      indoor: {
        eventId: indoorEventId,
        both: { athleteId: both, sb: "10.90" },
        outdoorOnly: { athleteId: invented, pr: "10.10" },
      },
      admin: createSupabaseOddsRepository(admin.client),
      player: createSupabaseOddsRepository(player.client),
    };
  });
} else {
  describe("Supabase odds repository", () => {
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
