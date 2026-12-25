import { describe, expect, it } from "vitest";

import type { ManagerBonus } from "@/domain/manager-rules";

import { createTestEvent, sql } from "./contract/database";
import { managerScoreContract } from "./contract/manager-score.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryManagerScoreStore,
  createSupabaseManagerScoreRepository,
  createSupabaseManagerScoreRunRepository,
} from "./index";

const bonuses = { first: 50 } as Record<ManagerBonus, number>;

const sprinter = (athleteId: string) => ({
  athleteId,
  family: "sprint" as const,
  discipline: "100 m",
});

managerScoreContract("in-memory fake", async () => {
  const athleteIds = ["a1", "a2", "a3"];
  const names = { a1: "Alice Fictive", a2: "Berthe Démo", a3: "Chloé Test" };
  const store = createInMemoryManagerScoreStore([
    {
      competitionId: "c1",
      slug: "meeting",
      lockAt: "2026-07-10T16:00:00Z",
      indoor: false,
      participants: [
        {
          leagueId: "L",
          userId: "zoe",
          bonuses,
          tablesDivisor: 10,
          lineup: {
            starters: [
              { ...sprinter("a1"), substituteId: null, threshold: null },
              { ...sprinter("a2"), substituteId: "a3", threshold: 10.5 },
            ],
            bench: [sprinter("a3")],
          },
        },
      ],
      performances: [
        {
          athleteId: "a1",
          discipline: "100 m",
          sex: "F",
          unit: "time",
          round: "final",
          status: "ok",
          place: 1,
          mark: "10.90",
          records: ["pb"],
        },
        {
          athleteId: "a3",
          discipline: "100 m",
          sex: "F",
          unit: "time",
          round: "final",
          status: "ok",
          place: 2,
          mark: "11.20",
          records: [],
        },
      ],
      names,
    },
  ]);
  return {
    competitionSlug: "meeting",
    competitionId: "c1",
    leagueId: "L",
    playerId: "zoe",
    athleteIds,
    names,
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false, userId: "zoe" }),
    outsider: store.session({ isAdmin: false, userId: "max" }),
    runs: { admin: store.runs({ isAdmin: true }), player: store.runs({ isAdmin: false }) },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  managerScoreContract("Supabase (local)", async () => {
    const [admin, player, outsider] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    const { competitionSlug, eventId, athleteIds } = createTestEvent();
    const competitionId = sql(`select id from competitions where slug = '${competitionSlug}'`);
    const ids = athleteIds.map((id) => `'${id}'`).join(", ");
    const names = Object.fromEntries(
      sql(`select string_agg(id || '=' || name, '|') from athletes where id in (${ids})`)
        .split("|")
        .map((pair) => pair.split("=") as [string, string]),
    );
    // The player's league, mercato closed; their lineup before the lock, then the event starts.
    const leagueId = sql(`insert into manager_leagues (name, owner_id, rules, competition_ids,
                            mercato_opened_at, mercato_closed_at)
      values ('Points', '${player.userId}', '{"bonuses": {"first": 50}, "tablesDivisor": 10}',
              array['${competitionId}']::uuid[], now() - interval '3 days', now() - interval '1 day')
      returning id`);
    sql(
      `insert into manager_members (league_id, user_id) values ('${leagueId}', '${player.userId}')`,
    );
    sql(`insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
         values ('${leagueId}', '${competitionId}', '${player.userId}',
                 array['${athleteIds[0]}', '${athleteIds[1]}']::uuid[])`);
    // The match sheet: the third athlete on the bench, designated for the second one.
    sql(`insert into manager_lineup_entries (league_id, competition_id, user_id, athlete_id, role,
                                             slot, discipline, substitute_id, threshold)
         values ('${leagueId}', '${competitionId}', '${player.userId}', '${athleteIds[0]}',
                 'starter', 1, '100 m', null, null),
                ('${leagueId}', '${competitionId}', '${player.userId}', '${athleteIds[1]}',
                 'starter', 2, '100 m', '${athleteIds[2]}', 10.5),
                ('${leagueId}', '${competitionId}', '${player.userId}', '${athleteIds[2]}',
                 'substitute', 1, '100 m', null, null)`);
    sql(`update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
         where id = '${eventId}'`);
    sql(`insert into event_performances (event_id, athlete_id, status, place, mark, records)
         values ('${eventId}', '${athleteIds[0]}', 'ok', 1, '10.90', array['pb']),
                ('${eventId}', '${athleteIds[2]}', 'ok', 2, '11.20', '{}')`);
    // The official result of the only event, drawn from the sheet: the competition is complete (#1457).
    sql(`insert into results (event_id, athlete_id, rank, mark)
         values ('${eventId}', '${athleteIds[0]}', 1, '10.90'),
                ('${eventId}', '${athleteIds[2]}', 2, '11.20')`);
    return {
      competitionSlug,
      competitionId,
      leagueId,
      playerId: player.userId,
      athleteIds,
      names,
      admin: createSupabaseManagerScoreRepository(admin.client),
      player: createSupabaseManagerScoreRepository(player.client),
      outsider: createSupabaseManagerScoreRepository(outsider.client),
      runs: {
        admin: createSupabaseManagerScoreRunRepository(admin.client),
        player: createSupabaseManagerScoreRunRepository(player.client),
      },
    };
  });

  describe("Supabase Manager score repository and the scale of a competition (#2377)", () => {
    it("reads the joker values of the competition, not the current ones", async () => {
      // given a competition past its first lock, whose joker values were put right
      const admin = await signedInPlayer(url, key);
      await promoteToAdmin(admin);
      const { competitionSlug } = createTestEvent();
      sql(`insert into scale_versions (key, value, corrects)
        select r.key, r.value, c.id from competitions c,
          (values ('joker_captain', 3), ('joker_home_advantage', 12)) r(key, value)
        where c.slug = '${competitionSlug}'`);

      // when its sheet is read to be scored
      const sheet = await createSupabaseManagerScoreRepository(admin.client).sheet(competitionSlug);

      // then its matchday counts with them
      if (!sheet || sheet === "not_admin") throw new Error("no sheet");
      expect(sheet.jokerValues).toMatchObject({ captain: 3, home_advantage: 12 });
    });
  });
} else {
  describe("Supabase Manager score repository", () => {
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
