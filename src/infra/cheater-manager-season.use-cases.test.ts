import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { computeManagerScores, type ManagerScoreLine } from "@/application/manager-scores";
import { managerStandings, seasonDuels } from "@/domain/manager-championship";

import {
  correctedSeason,
  countedApart,
  managerSeason,
  SEASON_BONUSES,
  SEASON_PLAYERS,
  seasonAthletes,
  seasonPerformances,
  seasonScoringSheet,
  tableApart,
  type ManagerSeason,
} from "./contract/manager-season-rules";
import { sql, sqlScript } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryManagerScoreStore, createSupabaseManagerScoreRepository } from "./index";

/**
 * Issue #2365 (v0.78 attack tests): whole Manager seasons drawn at random, counted by the app and
 * counted apart from the published rules: bonuses, cards, captain, substitutes, withdrawals, then a
 * result corrected after the last matchday.
 */

/** The scores of a matchday, computed by the app. */
async function computed(season: ManagerSeason, index: number): Promise<ManagerScoreLine[]> {
  const store = createInMemoryManagerScoreStore([
    { ...seasonScoringSheet(season, index), slug: "day", names: {} },
  ]);
  return computeManagerScores({ scores: store.session({ isAdmin: true }) }).execute({
    competitionSlug: "day",
  });
}

async function expectSameSeason(season: ManagerSeason) {
  const scores = [];
  for (const index of season.days.keys()) {
    for (const line of await computed(season, index)) {
      const apart = countedApart(season, index, line.userId);
      const athletes = line.athletes.map((a) => `${a.athleteId}:${a.total}`).sort();
      expect({ athletes, total: line.total }).toEqual(apart);
      scores.push({ competitionId: `c${index}`, userId: line.userId, total: line.total });
    }
  }
  const matchdays = season.duels.map((duels, i) => ({
    round: i + 1,
    competitionId: `c${i}`,
    bonus: duels.length === 0,
  }));
  const fixtures = season.duels.flatMap((duels, i) => duels.map((d) => ({ round: i + 1, ...d })));
  const table = managerStandings(SEASON_PLAYERS, seasonDuels(matchdays, fixtures, scores));
  expect(table.map((r) => `${r.userId}:${r.points}:${r.difference}:${r.scored}`)).toEqual(
    tableApart(season),
  );
}

describe("a whole Manager season counted apart (#2365)", () => {
  it("gives every athlete, every matchday and the table the points of the published rules", async () => {
    await fc.assert(fc.asyncProperty(managerSeason, expectSameSeason), { numRuns: 200 });
  });

  it("gives the same points as the rules once a result is corrected after the season", async () => {
    await fc.assert(
      fc.asyncProperty(managerSeason, (season) => expectSameSeason(correctedSeason(season))),
      { numRuns: 100 },
    );
  });
});

// The same season through the database: the sheets it gives to the app, the scores it keeps and the
// honours it makes, then makes again. Only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

describe("a whole Manager season in the database (#2365)", () => {
  it.skipIf(!url || !key)(
    "keeps the points counted apart, up to the honours and a correction after the end",
    { timeout: 60_000 },
    async () => {
      // Given a season of four players, every lineup and card down before the locks
      const season = fc.sample(managerSeason, { seed: 2365, numRuns: 1 })[0]!;
      const admin = await signedInPlayer(url!, key!);
      await promoteToAdmin(admin);
      const tag = `saison-triche-${Date.now()}`;
      const ids = new Map<string, string>();
      const id = (name: string) => {
        if (!ids.has(name)) ids.set(name, crypto.randomUUID());
        return ids.get(name)!;
      };
      const events = season.days.flatMap((_, day) =>
        ["100 m", "800 m", "Saut en longueur"].flatMap((discipline) =>
          ["final", "series"].map((round) => ({
            day,
            discipline,
            round,
            id: id(`${day}|${discipline}|${round}`),
          })),
        ),
      );
      const text = (value: string | null | undefined) => (value == null ? "null" : `'${value}'`);
      const rows = (values: string[][]) => values.map((v) => `(${v.join(", ")})`).join(",\n");
      const starters = season.days.flatMap((d, day) =>
        SEASON_PLAYERS.flatMap((p) => (d.sheets[p] ? [{ day, p, sheet: d.sheets[p]! }] : [])),
      );
      const league = id("league");
      sqlScript(`begin;
        insert into auth.users (id, email) values ${rows(SEASON_PLAYERS.map((p) => [text(id(p)), text(`${tag}-${p}@example.test`)]))};
        insert into profiles (id, pseudo, age_confirmed_at)
          values ${rows(SEASON_PLAYERS.map((p) => [text(id(p)), text(`S${Date.now()}${p}`), "now()"]))};
        insert into athletes (id, slug, name, country_code, gender)
          values ${rows(seasonAthletes.map((a, i) => [text(id(a.id)), text(`${tag}-${a.id}`), text(`Saison Inventée ${i}`), "'FRA'", "'F'"]))};
        insert into athlete_disciplines (athlete_id, discipline, is_primary)
          values ${rows(seasonAthletes.map((a) => [text(id(a.id)), text(a.event.discipline), "true"]))};
        insert into competitions (id, slug, name, starts_on, ends_on)
          values ${rows(season.days.map((_, i) => [text(id(`c${i}`)), text(`${tag}-${i}`), text(`Saison ${i}`), "current_date", "current_date"]))};
        insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
          values ${rows(events.map((e, i) => [text(e.id), text(id(`c${e.day}`)), text(`${tag}-e${i}`), text(e.discipline), "'F'", text(e.round), "now() + interval '1 day'", "now() + interval '1 day'"]))};
        insert into entries (event_id, athlete_id)
          values ${rows(events.flatMap((e) => seasonAthletes.filter((a) => a.event.discipline === e.discipline).map((a) => [text(e.id), text(id(a.id))])))};
        insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
          values ('${league}', 'Saison comptée', '${id("p1")}', '${JSON.stringify({
            budget: 500,
            tablesDivisor: 10,
            bonuses: SEASON_BONUSES,
            lineup: { max: 6, bench: 4, perFamily: 2, families: 3 },
            quotas: ["sprint", "distance", "field"].map((family) => ({
              family,
              min: 4,
              minPerSex: 0,
              maxPerSex: 5,
            })),
          })}', array[${season.days.map((_, i) => text(id(`c${i}`))).join(", ")}]::uuid[], now() - interval '3 days');
        insert into manager_members (league_id, user_id, joined_at)
          values ${rows(SEASON_PLAYERS.map((p, i) => [text(league), text(id(p)), `now() - interval '${9 - i} days'`]))};
        insert into manager_rounds (league_id, round, ends_at) values ('${league}', 1, now());
        insert into manager_awards (league_id, athlete_id, user_id, amount, round)
          values ${rows(seasonAthletes.map((a) => [text(league), text(id(a.id)), text(id(a.player)), "10", "1"]))};
        insert into manager_matchdays (league_id, round, competition_id, bonus)
          values ${rows(season.duels.map((d, i) => [text(league), `${i + 1}`, text(id(`c${i}`)), `${d.length === 0}`]))};
        insert into manager_fixtures (league_id, round, home_id, away_id)
          values ${rows(season.duels.flatMap((ds, i) => ds.map((d) => [text(league), `${i + 1}`, text(id(d.home)), text(id(d.away))])))};
        update manager_leagues set mercato_closed_at = now() - interval '1 day' where id = '${league}';
        -- Nobody's last lineup is carried over: a missing one is part of the season.
        insert into manager_lineup_carry_overs (league_id, competition_id)
          values ${rows(season.days.map((_, i) => [text(league), text(id(`c${i}`))]))};
        insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
          values ${rows(starters.map((s) => [text(league), text(id(`c${s.day}`)), text(id(s.p)), `array[${s.sheet.starters.map((a) => text(id(a.athleteId))).join(", ")}]::uuid[]`]))};
        insert into manager_lineup_entries
          (league_id, competition_id, user_id, athlete_id, role, slot, discipline, substitute_id, threshold)
          values ${rows(
            starters.flatMap((s) => {
              const line = [text(league), text(id(`c${s.day}`)), text(id(s.p))];
              return [
                ...s.sheet.starters.map((a, i) => [
                  ...line,
                  text(id(a.athleteId)),
                  "'starter'",
                  `${i + 1}`,
                  text(a.discipline),
                  text(a.substituteId && id(a.substituteId)),
                  `${a.threshold}::numeric`,
                ]),
                ...s.sheet.bench.map((a, i) => [
                  ...line,
                  text(id(a.athleteId)),
                  "'substitute'",
                  `${i + 1}`,
                  text(a.discipline),
                  "null",
                  "null::numeric",
                ]),
              ];
            }),
          )};
        insert into manager_joker_plays
          (league_id, user_id, competition_id, kind, athlete_id, discipline, replaced_id, coached_at, record_mark, record_value)
          values ${rows(
            season.days.flatMap((d, day) =>
              SEASON_PLAYERS.flatMap((p) => {
                const card = d.cards[p];
                if (!card) return [];
                return [
                  [
                    text(league),
                    text(id(p)),
                    text(id(`c${day}`)),
                    text(card.kind),
                    `${text(card.athleteId && id(card.athleteId))}::uuid`,
                    text(card.discipline),
                    `${text(card.replacedId && id(card.replacedId))}::uuid`,
                    card.kind === "coaching" ? "now()" : "null::timestamptz",
                    text(card.record && "fiche"),
                    `${card.record?.value ?? null}::numeric`,
                  ],
                ];
              }),
            ),
          )};
        update events set starts_at = now() - interval '1 hour', lock_at = now() - interval '1 hour'
          where competition_id = any (array[${season.days.map((_, i) => text(id(`c${i}`))).join(", ")}]::uuid[]);
        commit;`);
      const players = new Map(SEASON_PLAYERS.map((p) => [id(p), p as string]));
      const athletes = new Map(seasonAthletes.map((a) => [id(a.id), a.id]));
      const scores = createSupabaseManagerScoreRepository(admin.client);

      // The admin enters the six sheets of a matchday, then the app computes its scores.
      const enter = async (of: ManagerSeason, day: number) => {
        for (const event of events.filter((e) => e.day === day)) {
          const lines = seasonPerformances(of.days[day]!)
            .filter((l) => l.discipline === event.discipline && l.round === event.round)
            .map((l) => ({
              athlete_id: id(l.athleteId),
              status: l.status,
              place: l.place,
              mark: l.mark,
              records: l.records,
            }));
          const { error } = await admin.client.rpc("admin_set_performances", {
            p_event: event.id,
            p_lines: lines,
          });
          expect(error).toBeNull();
          // A round without a podium has no official result: the matchday would stay provisional.
          sql(`insert into results (event_id, athlete_id, rank)
            select event_id, athlete_id, 1 from entries where event_id = '${event.id}'
              and not exists (select 1 from results where event_id = '${event.id}') limit 1`);
        }
        await computeManagerScores({ scores }).execute({ competitionSlug: `${tag}-${day}` });
      };
      const kept = (day: number) =>
        (
          JSON.parse(
            sql(`select coalesce(jsonb_agg(jsonb_build_object('user', user_id, 'total', total, 'athletes', athletes)), '[]')
               from manager_scores where competition_id = '${id(`c${day}`)}'`),
          ) as { user: string; total: number; athletes: { athlete_id: string; total: number }[] }[]
        ).map((s) => ({
          player: players.get(s.user)!,
          total: s.total,
          athletes: s.athletes.map((a) => `${athletes.get(a.athlete_id)}:${a.total}`).sort(),
        }));
      const honours = () =>
        (
          JSON.parse(
            sql(
              `select coalesce((select standings from manager_honours where league_id = '${league}'), '[]')`,
            ),
          ) as { user_id: string; points: number; difference: number; scored: number }[]
        ).map((r) => `${players.get(r.user_id)}:${r.points}:${r.difference}:${r.scored}`);
      const expectKept = (of: ManagerSeason) => {
        for (const day of of.days.keys()) {
          const lines = kept(day);
          expect(lines).toHaveLength(SEASON_PLAYERS.length);
          for (const { player, ...line } of lines)
            expect(line).toEqual(countedApart(of, day, player));
        }
        expect(honours()).toEqual(tableApart(of));
      };

      // When the whole season is played
      for (const day of season.days.keys()) await enter(season, day);
      // Then the scores and the honours are those counted apart
      expectKept(season);

      // And when the admin corrects a matchday of head-to-heads after the end
      const corrected = correctedSeason({
        ...season,
        correction: { ...season.correction, day: 2 },
      });
      await enter(corrected, 2);
      // Then the honours follow, and no other matchday moves
      expectKept(corrected);
      expect(honours()).not.toEqual(tableApart(season));

      sql(`delete from manager_leagues where id = '${league}'`);
      sql(`delete from competitions where slug like '${tag}-%'`);
      sql(`delete from auth.users where email like '${tag}-%'`);
      sql(`delete from athletes where slug like '${tag}-%'`);
    },
  );
});
