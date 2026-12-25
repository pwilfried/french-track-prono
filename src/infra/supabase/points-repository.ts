import type { SupabaseClient } from "@supabase/supabase-js";

import type { PointsRepository, ScoreLine } from "@/application/compute-event-points";
import { UseCaseError } from "@/application/errors";
import { parseMark, type MarkUnit } from "@/domain/discipline";
import { jokerValuesOf } from "@/domain/joker-values";
import type { JokerPoints } from "@/domain/league-jokers";
import type { EventOdds } from "@/domain/odds";
import type { ScoreReason, ScoringRules } from "@/domain/scoring";

import { slotFromRow } from "./podium-slot";
import { readAfter } from "./read-all";
import { scaleOf, type RuleRow } from "./scoring-rule-repository";

type PredictionRow = {
  user_id: string;
  p1: string | null;
  p2: string | null;
  p3: string | null;
  m1: number | string | null;
  m2: number | string | null;
  m3: number | string | null;
};

const num = (value: number | string | null) => (value === null ? null : Number(value));
type ScoreRow = {
  user_id: string;
  event_id: string;
  points: number;
  detail: { reasons?: ScoreReason[]; jokers?: JokerPoints; winnerMark?: number };
};

const RULE_KEYS: Record<string, keyof ScoringRules> = {
  exact_slot: "exactSlot",
  wrong_place: "wrongPlace",
  perfect_podium: "perfectPodium",
  flair_bonus: "flairBonus",
  flair_threshold: "flairThreshold",
  flair_min_players: "flairMinPlayers",
  odds_exact: "oddsExact",
  odds_one_off: "oddsOneOff",
  odds_two_off: "oddsTwoOff",
  mark_exact: "markExact",
  mark_near: "markNear",
};

/** The client must carry the admin's session: row level security decides who can write. */
export function createSupabasePointsRepository(client: SupabaseClient): PointsRepository {
  const fail = (): never => {
    throw new UseCaseError("POINTS_UNAVAILABLE");
  };
  // `results` only references `entries`, so the competition's events are read first.
  const eventsOf = async (competitionSlug: string) => {
    const { data, error } = await client
      .from("events")
      .select("id, round, starts_at, competitions!inner(slug)")
      .eq("competitions.slug", competitionSlug)
      .returns<{ id: string; round: string; starts_at: string }[]>();
    if (error) fail();
    return data!;
  };
  /** The events among `ids` with a result. */
  const withResult = async (ids: string[]) => {
    const { data, error } = await client
      .from("results")
      .select("event_id")
      .in("event_id", ids)
      .returns<{ event_id: string }[]>();
    if (error) fail();
    return new Set(data!.map((r) => r.event_id));
  };

  return {
    async loadEvent(eventId) {
      const event = await client
        .from("events")
        .select("lock_at, competitions!inner(slug, odds_enabled), disciplines(unit, tolerance)")
        .eq("id", eventId)
        .maybeSingle<{
          lock_at: string;
          competitions: { slug: string; odds_enabled: boolean };
          disciplines: { unit: MarkUnit; tolerance: number | string } | null;
        }>();
      if (event.error) fail();
      if (!event.data) return null;

      const [results, predictions, rules, odds, french] = await Promise.all([
        client
          .from("results")
          .select("athlete_id, rank, mark")
          .eq("event_id", eventId)
          .returns<{ athlete_id: string; rank: number; mark: string | null }[]>(),
        client
          .from("predictions")
          .select("user_id, p1, p2, p3, m1, m2, m3")
          .eq("event_id", eventId)
          .returns<PredictionRow[]>(),
        // The scale in force at the first lock of the competition, not the current one (#1309).
        client.rpc("competition_scale", { p_competition: event.data.competitions.slug }),
        client
          .from("event_odds")
          .select("athlete_id, odds")
          .eq("event_id", eventId)
          .returns<{ athlete_id: string | null; odds: number | string }[]>(),
        // The French athletes of the start list: « Cocorico » doubles them (#1248).
        client
          .from("entries")
          .select("athlete_id, athletes!inner(country_code)")
          .eq("event_id", eventId)
          .eq("athletes.country_code", "FRA")
          .returns<{ athlete_id: string }[]>(),
      ]);
      if (results.error || predictions.error || rules.error || odds.error || french.error) fail();
      const unit = event.data.disciplines?.unit;
      const other = odds.data!.find((o) => o.athlete_id === null);
      const eventOdds: EventOdds | null =
        event.data.competitions.odds_enabled && other
          ? {
              proposed: odds.data!.flatMap((o) =>
                o.athlete_id ? [{ athleteId: o.athlete_id, odds: Number(o.odds) }] : [],
              ),
              other: Number(other.odds),
            }
          : null;

      const scoring = {} as ScoringRules;
      const scale = scaleOf(rules.data as RuleRow[]);
      for (const [key, name] of Object.entries(RULE_KEYS)) {
        if (scale[key] !== undefined) scoring[name] = scale[key];
      }
      if (Object.keys(scoring).length !== Object.keys(RULE_KEYS).length) fail();

      return {
        lockAt: new Date(event.data.lock_at).toISOString(),
        results: results.data!.map((r) => {
          const markValue = r.mark && unit ? parseMark(r.mark, unit) : null;
          return { athleteId: r.athlete_id, rank: r.rank, ...(markValue !== null ? { markValue } : {}) };
        }),
        predictions: predictions.data!.map((p) => ({
          userId: p.user_id,
          first: slotFromRow(p.p1),
          second: slotFromRow(p.p2),
          third: slotFromRow(p.p3),
          ...(p.m1 !== null || p.m2 !== null || p.m3 !== null
            ? { marks: { first: num(p.m1), second: num(p.m2), third: num(p.m3) } }
            : {}),
        })),
        rules: scoring,
        jokerValues: jokerValuesOf(scale),
        bets: {
          odds: eventOdds,
          tolerance: event.data.disciplines ? Number(event.data.disciplines.tolerance) : null,
        },
        frenchAthletes: french.data!.map((e) => e.athlete_id),
      };
    },

    async findEventScores(eventId) {
      // Page by page past PostgREST's 1 000 rows, each page after the last player read: scoring
      // the final again gives its lines new random ids, but the same player (#2162).
      const { data, error } = await readAfter<Omit<ScoreRow, "event_id">>((after, size) => {
        let query = client
          .from("score_events")
          .select("user_id, points, detail")
          .eq("event_id", eventId)
          .eq("source", "prediction");
        if (after) query = query.gt("user_id", after.user_id);
        return query.order("user_id").limit(size);
      });
      if (error) fail();
      return data!.map(
        (row): ScoreLine => ({
          userId: row.user_id,
          points: row.points,
          reasons: row.detail.reasons ?? [],
          ...(row.detail.jokers ? { jokers: row.detail.jokers } : {}),
          ...(row.detail.winnerMark != null ? { winnerMark: Number(row.detail.winnerMark) } : {}),
        }),
      );
    },

    async progress(competitionSlug) {
      const events = await eventsOf(competitionSlug);
      const ids = events.map((e) => e.id);
      if (ids.length === 0) return { withResult: [], scored: [] };
      const [results, scores] = await Promise.all([
        withResult(ids),
        // Every score line of the competition, page by page: past 1 000 of them, scored finals
        // were undercounted (#2147).
        // Each page after the last (final, player) read, which a re-scoring keeps (#2162).
        readAfter<{ event_id: string; user_id: string }>((after, size) => {
          let query = client
            .from("score_events")
            .select("event_id, user_id")
            .eq("source", "prediction")
            .in("event_id", ids);
          if (after) {
            query = query.or(
              `event_id.gt.${after.event_id},and(event_id.eq.${after.event_id},user_id.gt.${after.user_id})`,
            );
          }
          return query.order("event_id").order("user_id").limit(size);
        }),
      ]);
      if (scores.error) fail();
      return { withResult: [...results], scored: [...new Set(scores.data!.map((r) => r.event_id))] };
    },

    async competitionEvents(competitionSlug) {
      const events = await eventsOf(competitionSlug);
      if (events.length === 0) return [];
      const results = await withResult(events.map((e) => e.id));
      return events.map((e) => ({
        eventId: e.id,
        final: e.round === "final",
        startsAt: new Date(e.starts_at).toISOString(),
        withResult: results.has(e.id),
      }));
    },

    async listMine(userId, competitionSlug) {
      const { data, error } = await client
        .from("score_events")
        .select("user_id, event_id, points, detail, events!inner(competitions!inner(slug))")
        .eq("user_id", userId)
        .eq("source", "prediction")
        .eq("events.competitions.slug", competitionSlug)
        .returns<ScoreRow[]>();
      if (error) fail();
      return data!.map((row) => ({
        userId: row.user_id,
        eventId: row.event_id,
        points: row.points,
        reasons: row.detail.reasons ?? [],
      }));
    },

    async replaceEventScores(eventId, lines) {
      const { error } = await client.rpc("set_event_scores", {
        p_event: eventId,
        p_lines: lines.map((l) => ({
          user_id: l.userId,
          points: l.points,
          detail: {
            reasons: l.reasons,
            ...(l.jokers ? { jokers: l.jokers } : {}),
            ...(l.winnerMark != null ? { winnerMark: l.winnerMark } : {}),
          },
        })),
      });
      if (!error) return "saved";
      // 42501: the session is not an admin's.
      if (error.code === "42501") return "not_admin";
      return fail();
    },
  };
}
