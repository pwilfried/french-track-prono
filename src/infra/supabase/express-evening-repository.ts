import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  ExpressEveningRepository,
  ExpressRefusal,
} from "@/application/manager-express-admin";
import type { CompetitionVenue } from "@/domain/competition";
import type { DisciplineFamily, MarkUnit } from "@/domain/discipline";

/** The error codes of 20261224060000_manager_express_evenings.sql. */
const REFUSALS: Record<string, ExpressRefusal> = {
  "42501": "not_admin",
  P0002: "not_found",
  "23514": "invalid",
  FT090: "published",
  FT091: "events",
  FT092: "athletes",
  FT093: "choice",
  FT094: "late",
};

type EveningRow = {
  id: string;
  competition_id: string;
  budget: number;
  event_count: number;
  published_at: string | null;
  lock_at: string | null;
  competitions: { name: string; starts_on: string; venue: CompetitionVenue };
};

type CandidateRow = {
  id: string;
  discipline: string;
  gender: "F" | "M" | "X";
  starts_at: string;
  disciplines: { family: DisciplineFamily; unit: MarkUnit; lower_is_better: boolean } | null;
  event_odds: { athlete_id: string | null; odds: number | string }[];
  entries: {
    athlete_id: string;
    season_best: string | null;
    athletes: {
      name: string;
      athlete_records: {
        discipline: string;
        kind: string;
        surface: "outdoor" | "indoor";
        mark: string;
      }[];
    };
  }[];
};

/**
 * An event with its entrants and what prices them: their odds and their marks of the discipline.
 * The SB of the start list stands for a missing one, on the surface of the competition.
 */
function candidateOf(c: CandidateRow, venue: CompetitionVenue) {
  // numeric columns come back as text.
  const oddsOf = (athleteId: string | null) => {
    const row = c.event_odds.find((o) => o.athlete_id === athleteId);
    return row ? Number(row.odds) : null;
  };
  return {
    eventId: c.id,
    discipline: c.discipline,
    gender: c.gender,
    family: c.disciplines?.family ?? null,
    unit: c.disciplines?.unit ?? "time",
    lowerIsBetter: c.disciplines?.lower_is_better ?? true,
    otherOdds: oddsOf(null),
    startsAt: iso(c.starts_at)!,
    entrants: c.entries
      .map((en) => {
        const marks = (surface: "outdoor" | "indoor") => {
          const of = (kind: "pr" | "sb") =>
            en.athletes.athlete_records.find(
              (r) => r.discipline === c.discipline && r.surface === surface && r.kind === kind,
            )?.mark ?? null;
          const listed = surface === venue ? en.season_best || null : null;
          return { sb: of("sb") ?? listed, pb: of("pr") };
        };
        return {
          athleteId: en.athlete_id,
          name: en.athletes.name,
          seasonBest: en.season_best || null,
          odds: oddsOf(en.athlete_id),
          outdoor: marks("outdoor"),
          indoor: marks("indoor"),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "fr")),
  };
}

const iso = (at: string | null) => (at === null ? null : new Date(at).toISOString());

/**
 * Manager express evenings (#2039): read from the tables (drafts by the admins only), written
 * through the admin_ functions of the database, which check everything again.
 */
export function createSupabaseExpressEveningRepository(
  client: SupabaseClient,
): ExpressEveningRepository {
  return {
    async list() {
      const { data, error } = await client
        .from("express_evenings")
        .select("id, published_at, lock_at, competitions!inner(name, starts_on)")
        .order("created_at", { ascending: false })
        .returns<Pick<EveningRow, "id" | "published_at" | "lock_at" | "competitions">[]>();
      if (error) throw new UseCaseError("EXPRESS_UNAVAILABLE");
      return data.map((row) => ({
        id: row.id,
        competitionName: row.competitions.name,
        startsOn: row.competitions.starts_on,
        publishedAt: iso(row.published_at),
        lockAt: iso(row.lock_at),
      }));
    },

    async get(id) {
      const evening = await client
        .from("express_evenings")
        .select(
          "id, competition_id, budget, event_count, published_at, lock_at, competitions!inner(name, starts_on, venue)",
        )
        .eq("id", id)
        .returns<EveningRow[]>()
        .maybeSingle();
      if (evening.error) {
        // Not a uuid: no such evening.
        if (evening.error.code === "22P02") return null;
        throw new UseCaseError("EXPRESS_UNAVAILABLE");
      }
      if (!evening.data) return null;
      const row = evening.data;
      const [events, prices, candidates] = await Promise.all([
        client
          .from("express_events")
          .select("event_id, position")
          .eq("evening_id", id)
          .order("position")
          .returns<{ event_id: string }[]>(),
        client
          .from("express_prices")
          .select("event_id, athlete_id, price")
          .eq("evening_id", id)
          .order("price", { ascending: false })
          .returns<{ event_id: string; athlete_id: string; price: number }[]>(),
        client
          .from("events")
          .select(
            "id, discipline, gender, starts_at, disciplines(family, unit, lower_is_better), event_odds(athlete_id, odds), entries(athlete_id, season_best, athletes(name, athlete_records(discipline, kind, surface, mark)))",
          )
          .eq("competition_id", row.competition_id)
          .order("starts_at")
          .returns<CandidateRow[]>(),
      ]);
      if (events.error || prices.error || candidates.error)
        throw new UseCaseError("EXPRESS_UNAVAILABLE");
      return {
        id: row.id,
        competitionName: row.competitions.name,
        venue: row.competitions.venue,
        budget: row.budget,
        eventCount: row.event_count,
        publishedAt: iso(row.published_at),
        lockAt: iso(row.lock_at),
        events: events.data.map((e) => ({
          eventId: e.event_id,
          prices: prices.data
            .filter((p) => p.event_id === e.event_id)
            .map((p) => ({ athleteId: p.athlete_id, price: p.price })),
        })),
        candidates: candidates.data.map((c) => candidateOf(c, row.competitions.venue)),
      };
    },

    async create(competitionSlug) {
      const { data, error } = await client.rpc("admin_create_express_evening", {
        p_competition: competitionSlug,
      });
      if (!error) return { id: data as string };
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown_competition";
      throw new UseCaseError("EXPRESS_UNAVAILABLE");
    },

    async save(id, input) {
      const { error } = await client.rpc("admin_save_express_evening", {
        p_evening: id,
        p_budget: input.budget,
        p_event_count: input.eventCount,
        p_events: input.events.map((e) => ({
          event_id: e.eventId,
          prices: e.prices.map((p) => ({ athlete_id: p.athleteId, price: p.price })),
        })),
      });
      if (!error) return "saved";
      const refusal = REFUSALS[error.code];
      if (refusal) return refusal;
      throw new UseCaseError("EXPRESS_UNAVAILABLE");
    },

    async publish(id) {
      const { data, error } = await client.rpc("admin_publish_express_evening", {
        p_evening: id,
      });
      if (!error) return { lockAt: iso(data as string)! };
      const refusal = REFUSALS[error.code];
      if (refusal) return refusal;
      throw new UseCaseError("EXPRESS_UNAVAILABLE");
    },
  };
}
