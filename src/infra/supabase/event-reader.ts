import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { DisciplineFamily, MarkUnit } from "@/domain/discipline";
import type { EventReader } from "@/application/list-events";
import {
  winnerOf,
  type Entry,
  type EventGender,
  type EventStatus,
  type EventSummary,
  type PreviousRound,
  type ResultLine,
} from "@/domain/event";
import { compareRounds, roundsBefore, type Round } from "@/domain/rounds";

import { CANCELLATION_COLUMNS, toCancellation, type CancellationRow } from "./cancellation-row";
import { LAP_COLUMNS, toLap, type LapRow } from "./lap-row";
import { toMarkRange, type MarkRangeRow } from "./mark-range-row";

type EventRow = CancellationRow & {
  id: string;
  competition_id: string;
  slug: string;
  discipline: string;
  gender: EventGender;
  starts_at: string;
  lock_at: string;
  is_featured: boolean;
  status: EventStatus;
  round: Round;
};

/**
 * A read of one event that failed, with what the server log needs to tell why (#1815): the table
 * and the database code (57014 a statement timeout, PGRST003 no free connection, empty when the
 * request never got an answer).
 */
function unavailable(table: string, error: { code?: string }): UseCaseError {
  return new UseCaseError("EVENTS_UNAVAILABLE", { cause: `${table} ${error.code || "no-answer"}` });
}

type EntryRow = {
  season_best: string | null;
  athletes: { id: string; slug: string; name: string; country_code: string };
};

type ResultRow = { athlete_id: string; rank: number; mark: string | null };

const EVENT_COLUMNS = `id, competition_id, slug, discipline, gender, starts_at, lock_at, is_featured, status, round, ${CANCELLATION_COLUMNS}` as const;

function toSummary(row: EventRow): EventSummary {
  return {
    id: row.id,
    slug: row.slug,
    discipline: row.discipline,
    gender: row.gender,
    startsAt: new Date(row.starts_at).toISOString(),
    lockAt: new Date(row.lock_at).toISOString(),
    isFeatured: row.is_featured,
    status: row.status,
    round: row.round,
    cancellation: toCancellation(row),
  };
}

type RoundResultRow = {
  event_id: string;
  rank: number;
  mark: string | null;
  entries: { athletes: { id: string; slug: string; name: string; country_code: string } };
};

function resultLine({ rank, mark, entries: { athletes: a } }: RoundResultRow): ResultLine {
  return { athleteId: a.id, slug: a.slug, name: a.name, countryCode: a.country_code, rank, mark };
}

/** The rounds to run before an event (`roundsBefore`), with their results. */
async function previousRounds(client: SupabaseClient, event: EventRow): Promise<PreviousRound[]> {
  const race = await client
    .from("events")
    .select(LAP_COLUMNS)
    .eq("competition_id", event.competition_id)
    .eq("discipline", event.discipline)
    .eq("gender", event.gender)
    .returns<LapRow[]>();
  if (race.error) throw new UseCaseError("EVENTS_UNAVAILABLE");
  const laps = race.data.map(toLap);
  const self = laps.find((r) => r.id === event.id);
  const rounds = self ? roundsBefore(self, laps) : [];
  if (rounds.length === 0) return [];
  // Results reach athletes through the start list (composite foreign key on entries).
  const results = await client
    .from("results")
    .select("event_id, rank, mark, entries!inner(athletes!inner(id, slug, name, country_code))")
    .in(
      "event_id",
      rounds.map((r) => r.id),
    )
    .order("rank")
    .returns<RoundResultRow[]>();
  if (results.error) throw new UseCaseError("EVENTS_UNAVAILABLE");
  return rounds
    .sort((a, b) => compareRounds(a.round, b.round) || a.slug.localeCompare(b.slug))
    .map((round) => ({
      slug: round.slug,
      round: round.round,
      status: round.status,
      direct: round.direct,
      results: results.data.filter((r) => r.event_id === round.id).map(resultLine),
    }));
}

export function createSupabaseEventReader(client: SupabaseClient): EventReader {
  return {
    async listByCompetition(competitionSlug) {
      const { data, error } = await client
        .from("events")
        .select(`${EVENT_COLUMNS}, competitions!inner(slug)`)
        .eq("competitions.slug", competitionSlug)
        .returns<EventRow[]>();
      if (error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      if (data.length === 0) return [];

      // The first lines of each result, the winner on the card (#800).
      const firsts = await client
        .from("results")
        .select("event_id, rank, mark, entries!inner(athletes!inner(id, slug, name, country_code))")
        .in(
          "event_id",
          data.map((e) => e.id),
        )
        .eq("rank", 1)
        .returns<RoundResultRow[]>();
      if (firsts.error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      const firstsOf = new Map<string, ResultLine[]>();
      for (const row of firsts.data) {
        const lines = firstsOf.get(row.event_id) ?? [];
        lines.push(resultLine(row));
        firstsOf.set(row.event_id, lines);
      }
      return data.map((row) => ({ ...toSummary(row), winner: winnerOf(firstsOf.get(row.id) ?? []) }));
    },

    async findBySlug(competitionSlug, eventSlug) {
      const query = client
        .from("events")
        .select(`${EVENT_COLUMNS}, sub_disciplines, competitions!inner(slug, odds_enabled), disciplines(unit, family, mark_min, mark_max)`)
        .eq("slug", eventSlug);
      const found = await (competitionSlug === null
        ? query
        : query.eq("competitions.slug", competitionSlug)
      ).maybeSingle<
        EventRow & {
          sub_disciplines: string[] | null;
          competitions: { slug: string; odds_enabled: boolean };
          disciplines: ({ unit: MarkUnit; family: DisciplineFamily } & MarkRangeRow) | null;
        }
      >();
      if (found.error) throw unavailable("events", found.error);
      if (!found.data) return null;

      const [entriesQuery, resultsQuery, withdrawnQuery] = await Promise.all([
        client
          .from("entries")
          .select("season_best, athletes!inner(id, slug, name, country_code)")
          .eq("event_id", found.data.id)
          .returns<EntryRow[]>(),
        client
          .from("results")
          .select("athlete_id, rank, mark")
          .eq("event_id", found.data.id)
          .order("rank")
          .returns<ResultRow[]>(),
        client
          .from("entry_withdrawals")
          .select("athletes!inner(id, name)")
          .eq("event_id", found.data.id)
          .returns<{ athletes: { id: string; name: string } }[]>(),
      ]);
      if (entriesQuery.error) throw unavailable("entries", entriesQuery.error);
      if (resultsQuery.error) throw unavailable("results", resultsQuery.error);
      if (withdrawnQuery.error) throw unavailable("entry_withdrawals", withdrawnQuery.error);

      const entries: Entry[] = entriesQuery.data.map((row) => ({
        athleteId: row.athletes.id,
        slug: row.athletes.slug,
        name: row.athletes.name,
        countryCode: row.athletes.country_code,
        seasonBest: row.season_best,
      }));
      // Every result belongs to an entry (foreign key), so athlete details come from the start list.
      const byId = new Map(entries.map((entry) => [entry.athleteId, entry]));
      const results: ResultLine[] = resultsQuery.data.flatMap((row) => {
        const entry = byId.get(row.athlete_id);
        if (!entry) return [];
        return [
          {
            athleteId: entry.athleteId,
            slug: entry.slug,
            name: entry.name,
            countryCode: entry.countryCode,
            rank: row.rank,
            mark: row.mark,
          },
        ];
      });

      return {
        ...toSummary(found.data),
        entries,
        withdrawn: withdrawnQuery.data.map(({ athletes: a }) => ({ athleteId: a.id, name: a.name })),
        results,
        subDisciplines: found.data.sub_disciplines ?? [],
        previousRounds: await previousRounds(client, found.data),
        oddsRequired: found.data.competitions.odds_enabled,
        competitionSlug: found.data.competitions.slug,
        ...(found.data.disciplines
          ? {
              markUnit: found.data.disciplines.unit,
              markFamily: found.data.disciplines.family,
              markRange: toMarkRange(found.data.disciplines),
            }
          : {}),
      };
    },
  };
}
