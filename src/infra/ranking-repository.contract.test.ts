import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { RankingLine, RankingRepository } from "@/application/rankings";

import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";

import { createTestEvent, sql, sqlBulk } from "./contract/database";
import {
  rankingRepositoryContract,
  type RankingWorld,
} from "./contract/ranking-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryRankingRepository, createSupabaseRankingRepository } from "./index";

const lines = (
  ana: string,
  bob: string,
  anaPseudo: string,
  bobPseudo: string,
  eventId: string,
  eventStartsAt: string,
  eventLockAt: string,
  eventFamily: RankingLine["eventFamily"],
): RankingLine[] => [
  {
    userId: ana,
    pseudo: anaPseudo,
    bib: { number: 7, color: "blue" },
    points: 12,
    reasons: [{ kind: "perfect_podium" }],
    jokers: { double: 24, all_or_nothing: 36, safety_net: 12, spy: 12, outsider: 12, cocorico: 12 },
    winnerMark: 10.62,
    eventId,
    eventStartsAt,
    eventLockAt,
    eventFamily,
    jokerValues: { ...DEFAULT_JOKER_VALUES, mirror: 8 },
    chronoMargin: 0.25,
  },
  {
    userId: bob,
    pseudo: bobPseudo,
    bib: { number: 7, color: "blue" },
    points: 3,
    reasons: [{ kind: "exact", slot: 1 }],
    eventId,
    eventStartsAt,
    eventLockAt,
    eventFamily,
    jokerValues: { ...DEFAULT_JOKER_VALUES, mirror: 8 },
    chronoMargin: 0.25,
  },
];

rankingRepositoryContract("in-memory fake", async () => {
  const expected = lines(
    "ana",
    "bob",
    "Ana",
    "Bob",
    "e1",
    "2026-11-23T19:00:00.000Z",
    "2026-11-23T18:55:00.000Z",
    "sprint",
  );
  return {
    competitionSlug: "c",
    expected,
    reader: createInMemoryRankingRepository({ c: expected }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  /** Ana and Bob scored in a competition of their own; `readerOf` picks who reads the lines. */
  const supabaseWorld = async (
    readerOf: (bob: SupabaseClient) => RankingRepository,
  ): Promise<RankingWorld> => {
    const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const pseudoOf = (id: string) => sql(`select pseudo from profiles where id = '${id}'`);
    const { competitionSlug, eventId } = createTestEvent();
    // The values of this competition (#1311, #1320), not the current ones.
    sql(`insert into scale_versions (key, value, corrects)
      select r.key, r.value, e.competition_id from events e,
        lateral (values ('joker_mirror', 8), ('chrono_margin:' || e.discipline, 0.25)) r(key, value)
      where e.id = '${eventId}'`);
    const isoOf = (column: string) =>
      new Date(
        sql(
          `select to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from events where id = '${eventId}'`,
        ),
      ).toISOString();
    const startsAt = isoOf("starts_at");
    const lockAt = isoOf("lock_at");
    const expected = lines(
      ana.userId,
      bob.userId,
      pseudoOf(ana.userId),
      pseudoOf(bob.userId),
      eventId,
      startsAt,
      lockAt,
      // The family of the event's discipline (#613).
      sql(`select d.family from events e join disciplines d on d.name = e.discipline
        where e.id = '${eventId}'`) as RankingLine["eventFamily"],
    );
    for (const l of expected) {
      // A new profile draws a random bib: pin it to the expected one.
      sql(`update profiles set bib_number = ${l.bib.number}, bib_color = '${l.bib.color}'
        where id = '${l.userId}'`);
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
        select '${l.userId}', competition_id, id, 'prediction', ${l.points}, 'prediction',
               '${JSON.stringify({ reasons: l.reasons, jokers: l.jokers, winnerMark: l.winnerMark })}'::jsonb
        from events where id = '${eventId}'`);
    }
    return { competitionSlug, expected, reader: readerOf(bob.client) };
  };

  rankingRepositoryContract("Supabase (local)", () =>
    supabaseWorld((bob) => createSupabaseRankingRepository(bob)),
  );

  describe("Supabase ranking repository past PostgREST's 1 000 lines (#1953)", () => {
    it("reads every score line of a competition with more than 1 000 of them", async () => {
      // given Ana and Bob with a line on each of 600 locked finals of one competition: 1 200
      // lines. Locked, as scored finals are: 600 open finals would crowd the other tests' readers
      // of open finals, which share the database (« à faire » reads 200 of them at most).
      const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
      const { eventId } = createTestEvent();
      sql(`update events set lock_at = now() - interval '1 hour' where id = '${eventId}'`);
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select competition_id, slug || '-' || g, discipline, gender, starts_at, lock_at
        from events, generate_series(1, 599) g where id = '${eventId}'`);
      sqlBulk(
        `insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select u.id, e.competition_id, e.id, 'prediction', u.points, 'prediction'
        from events e, (values ('${ana.userId}'::uuid, 2), ('${bob.userId}'::uuid, 1)) u(id, points)
        where e.competition_id = (select competition_id from events where id = '${eventId}')`,
        ["score_events"],
      );
      const slug = sql(`select c.slug from competitions c join events e on e.competition_id = c.id
        where e.id = '${eventId}'`);
      // when Bob reads the lines of the competition
      const read = await createSupabaseRankingRepository(bob.client).competitionLines(slug);
      // then none is cut: each league member keeps the right total
      const total = (id: string) =>
        read.filter((l) => l.userId === id).reduce((sum, l) => sum + l.points, 0);
      expect(read).toHaveLength(1200);
      expect([total(ana.userId), total(bob.userId)]).toEqual([1200, 600]);
      // and a league of the two asks for their lines only, still past 1 000 (#1955)
      const members = await createSupabaseRankingRepository(bob.client).competitionLines(slug, [
        ana.userId,
        bob.userId,
      ]);
      expect(members).toHaveLength(1200);
    });

    it("counts every line once when the finals are scored again between two pages (#2146)", async () => {
      // given Ana and Bob with a line on each of 600 locked finals: 1 200 lines, two pages
      const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
      const { eventId } = createTestEvent();
      sql(`update events set lock_at = now() - interval '1 hour' where id = '${eventId}'`);
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select competition_id, slug || '-' || g, discipline, gender, starts_at, lock_at
        from events, generate_series(1, 599) g where id = '${eventId}'`);
      const competitionId = sql(`select competition_id from events where id = '${eventId}'`);
      sqlBulk(
        `insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select u.id, e.competition_id, e.id, 'prediction', u.points, 'prediction'
        from events e, (values ('${ana.userId}'::uuid, 2), ('${bob.userId}'::uuid, 1)) u(id, points)
        where e.competition_id = '${competitionId}'`,
        ["score_events"],
      );
      const slug = sql(`select slug from competitions where id = '${competitionId}'`);
      // and a reader whose finals are all scored again (delete, then insert: new random ids)
      // right after the first page of score lines comes back, as set_event_scores does
      const { data } = await bob.client.auth.getSession();
      let pages = 0;
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          headers: { Authorization: `Bearer ${data.session!.access_token}` },
          fetch: async (input, init) => {
            const response = await fetch(input, init);
            if (String(input).includes("/score_events") && pages++ === 0) {
              sql(`with gone as (delete from score_events
                  where competition_id = '${competitionId}' and source = 'prediction' returning *)
                insert into score_events (user_id, competition_id, event_id, source, points, reason)
                select user_id, competition_id, event_id, source, points, reason from gone`);
            }
            return response;
          },
        },
      });
      // when Bob reads the lines of the competition, then of a league of the two
      const repository = createSupabaseRankingRepository(client);
      const read = await repository.competitionLines(slug);
      pages = 0;
      const members = await repository.competitionLines(slug, [ana.userId, bob.userId]);
      // then no line is read twice nor skipped: each player keeps the right total
      for (const lines of [read, members]) {
        const total = (id: string) =>
          lines.filter((l) => l.userId === id).reduce((sum, l) => sum + l.points, 0);
        expect(new Set(lines.map((l) => `${l.eventId}:${l.userId}`)).size).toBe(1200);
        expect(lines).toHaveLength(1200);
        expect([total(ana.userId), total(bob.userId)]).toEqual([1200, 600]);
      }
    });
  });
} else {
  describe("Supabase ranking repository", () => {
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
