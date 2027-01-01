import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import {
  PLACED_SINCE_DAYS,
  type MyFinal,
  type MyPredictionsReader,
  type PlacedRow,
} from "@/application/my-predictions";
import type { DisciplineFamily } from "@/domain/discipline";
import type { EventGender } from "@/domain/event";
import type { LineJoker } from "@/domain/league-jokers";
import { awaitsRounds } from "@/domain/rounds";
import type { ScoreReason } from "@/domain/scoring";

import { CANCELLATION_COLUMNS, toCancellation, type CancellationRow } from "./cancellation-row";
import { toLap, type LapRow } from "./lap-row";
import { readPodiumGaps } from "./podium-gaps";
import { slotFromRow } from "./podium-slot";
import { readRounds } from "./read-rounds";

type FinalRow = CancellationRow & {
  id: string;
  slug: string;
  discipline: string;
  gender: EventGender;
  starts_at: string;
  lock_at: string;
  competitions: { slug: string; name: string };
  disciplines: { family: DisciplineFamily } | null;
};

type ToDoRow = FinalRow & LapRow & { predictions: unknown[]; entries: unknown[] };

type PodiumRow = FinalRow & {
  predictions: { p1: string | null; p2: string | null; p3: string | null }[];
  // A result shares the entry's key, so PostgREST embeds it as one object (or null), not a list.
  entries: { athlete_id: string; athletes: { name: string }; results: { rank: number } | null }[];
  entry_withdrawals: { athlete_id: string; athletes: { name: string } }[];
  league_joker_plays: { kind: string }[];
  score_events: {
    points: number;
    detail: { reasons?: ScoreReason[]; jokers?: Partial<Record<LineJoker, number>> };
  }[];
};

const FINAL =
  `id, slug, discipline, gender, starts_at, lock_at, ${CANCELLATION_COLUMNS}, competitions!inner(slug, name), disciplines(family)` as const;
/** All a card shows: my podium, the start list with the ranks, who withdrew (#3049), my jokers. */
const PODIUM = `${FINAL}, predictions!inner(p1, p2, p3), entries(athlete_id, athletes(name), results(rank)), entry_withdrawals(athlete_id, athletes(name)), league_joker_plays(kind)`;

function finalOf(row: FinalRow): MyFinal {
  return {
    eventId: row.id,
    eventSlug: row.slug,
    competitionSlug: row.competitions.slug,
    competitionName: row.competitions.name,
    discipline: row.discipline,
    gender: row.gender,
    family: row.disciplines?.family ?? null,
    startsAt: new Date(row.starts_at).toISOString(),
    lockAt: new Date(row.lock_at).toISOString(),
    cancellation: toCancellation(row),
  };
}

function podiumOf(row: PodiumRow): PlacedRow {
  const p = row.predictions[0]!;
  return {
    final: finalOf(row),
    podium: { first: slotFromRow(p.p1), second: slotFromRow(p.p2), third: slotFromRow(p.p3) },
    athletes: [
      ...row.entry_withdrawals.map((w) => ({
        athleteId: w.athlete_id,
        name: w.athletes.name,
        rank: null,
      })),
      ...row.entries.map((e) => ({
        athleteId: e.athlete_id,
        name: e.athletes.name,
        rank: e.results?.rank ?? null,
      })),
    ],
    jokers: row.league_joker_plays.map((j) => j.kind),
  };
}

const fail = (): never => {
  throw new UseCaseError("PREDICTION_UNAVAILABLE");
};

/**
 * The « Mes pronos » space (#1347): one read for each chip, from the events, with the player's
 * prediction, points and jokers embedded and filtered on them. The client carries the player's
 * session: row level security keeps another player's podium hidden until the lock.
 */
export function createSupabaseMyPredictionsReader(client: SupabaseClient): MyPredictionsReader {
  return {
    async toDo(userId) {
      const [{ data, error }, allGaps] = await Promise.all([
        client
        .from("events")
        .select(
          `${FINAL}, status, round, parent_id, competition_id, predictions(user_id), entries(athlete_id)`,
        )
        .eq("round", "final")
        .gt("lock_at", new Date().toISOString())
        .is("cancelled_at", null)
        .eq("predictions.user_id", userId)
        .order("lock_at")
        .order("slug")
        .limit(1, { referencedTable: "entries" })
        .limit(200)
        .returns<ToDoRow[]>(),
        readPodiumGaps(client),
      ]);
      if (error) fail();
      const gaps = Map.groupBy(allGaps, (g) => g.eventId);
      const finals = data!.filter((row) => row.predictions.length === 0 || gaps.has(row.id));
      const rounds = await readRounds(
        client,
        finals.map((row) => row.competition_id),
      );
      if (!rounds) return fail();
      return finals.flatMap((row) => {
        const waits = awaitsRounds(toLap(row), rounds);
        // Its start list often comes with its rounds: none yet is no reason to forget it.
        if (!waits && row.entries.length === 0) return [];
        const mine = gaps.get(row.id);
        return [{ ...finalOf(row), awaitsRounds: waits, ...(mine ? { gaps: mine } : {}) }];
      });
    },

    async myLeagues(userId) {
      // The player's own memberships; leagues and league_competitions are readable by members
      // only (RLS), so no other league name can come back.
      const { data, error } = await client
        .from("league_members")
        .select("leagues!inner(name, league_competitions(competitions(slug)))")
        .eq("user_id", userId)
        .returns<
          {
            leagues: {
              name: string;
              league_competitions: { competitions: { slug: string } }[];
            };
          }[]
        >();
      if (error) fail();
      return data!.map((m) => ({
        name: m.leagues.name,
        competitionSlugs: m.leagues.league_competitions.map((c) => c.competitions.slug),
      }));
    },

    async placed(userId) {
      const since = new Date(Date.now() - PLACED_SINCE_DAYS * 86_400_000).toISOString();
      const [{ data, error }, allGaps] = await Promise.all([
        client
        .from("events")
        .select(`${PODIUM}, score_events(points)`)
        .eq("predictions.user_id", userId)
        .eq("league_joker_plays.user_id", userId)
        .eq("score_events.user_id", userId)
        .eq("score_events.source", "prediction")
        .is("cancelled_at", null)
        .gte("starts_at", since)
        .order("starts_at")
        .order("slug")
        .returns<PodiumRow[]>(),
        readPodiumGaps(client),
      ]);
      if (error) fail();
      const incomplete = new Set(allGaps.map((g) => g.eventId));
      return data!
        .filter((row) => row.score_events.length === 0 && !incomplete.has(row.id))
        .map(podiumOf);
    },

    async scored(userId, page) {
      let query = client
        .from("events")
        .select(`${PODIUM}, score_events(points, detail)`)
        .eq("predictions.user_id", userId)
        .eq("league_joker_plays.user_id", userId)
        .eq("score_events.user_id", userId)
        .eq("score_events.source", "prediction")
        .or("score_events.not.is.null,cancelled_at.not.is.null");
      if (page.competitionSlug !== null) {
        query = query.eq("competitions.slug", page.competitionSlug);
      }
      const { data, error } = await query
        .order("starts_at", { ascending: false })
        .order("slug")
        .range(page.offset, page.offset + page.limit - 1)
        .returns<PodiumRow[]>();
      if (error) fail();
      return data!.map((row) => {
        // None on a cancelled final (#2302).
        const score = row.score_events[0] ?? { points: 0, detail: {} };
        return {
          ...podiumOf(row),
          points: score.points,
          reasons: score.detail.reasons ?? [],
          jokerPoints: score.detail.jokers ?? {},
        };
      });
    },
  };
}
