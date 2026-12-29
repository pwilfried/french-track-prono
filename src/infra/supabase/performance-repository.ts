import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { PerformanceRepository } from "@/application/enter-performances";
import type { Performance, PerformanceStatus, RecordFlag } from "@/domain/performance";
import type { Round } from "@/domain/rounds";

type Row = {
  athlete_id: string;
  status: PerformanceStatus;
  place: number | null;
  mark: string | null;
  records: RecordFlag[];
};

type RecordRow = { mark: string; mark_value: number | string; record_date: string | null };

type KnownRow = RecordRow & {
  athlete_id: string;
  kind: "pr" | "sb";
  source: string;
  result_event_id: string | null;
  /** What our results replaced (#2304); its record is null when there was none. */
  before_results: { record: RecordRow | null } | null;
};

/** Reads are public; writes and lineups go through admin RPCs, with the admin's own session. */
export function createSupabasePerformanceRepository(client: SupabaseClient): PerformanceRepository {
  return {
    async find(eventId) {
      const { data, error } = await client
        .from("event_performances")
        .select("athlete_id, status, place, mark, records")
        .eq("event_id", eventId)
        .returns<Row[]>();
      if (error) throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
      return data.map(
        (row): Performance => ({
          athleteId: row.athlete_id,
          status: row.status,
          place: row.place,
          mark: row.mark,
          records: row.records,
        }),
      );
    },

    async linedUp(eventId) {
      const { data, error } = await client.rpc("admin_manager_lined_up", { p_event: eventId });
      if (!error) return (data ?? []) as string[];
      // 42501: the session is not an admin's.
      if (error.code === "42501") return "not_admin";
      throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
    },

    async finishedSeasons(eventId) {
      const { data, error } = await client.rpc("admin_finished_manager_seasons", {
        p_event: eventId,
      });
      if (!error) return data as number;
      if (error.code === "42501") return "not_admin";
      throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
    },

    async placeScoring(eventId) {
      const { data, error } = await client
        .from("events")
        .select(
          `round, entries(athletes!inner(kind)),
           express_events(express_evenings!inner(published_at)),
           competitions!inner(national_team_games(published_at))`,
        )
        .eq("id", eventId)
        .maybeSingle<{
          round: Round;
          entries: { athletes: { kind: "athlete" | "team" } }[];
          express_events: { express_evenings: { published_at: string | null } }[];
          competitions: { national_team_games: { published_at: string | null } | null };
        }>();
      if (error || !data) throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
      return {
        individualFinal:
          data.round === "final" && data.entries.some((e) => e.athletes.kind === "athlete"),
        // An admin reads the drafts too: only a published game counts.
        express: data.express_events.some((e) => e.express_evenings.published_at !== null),
        nationalTeam: !!data.competitions.national_team_games?.published_at,
      };
    },

    async knownRecords(eventId) {
      const event = await client
        .from("events")
        .select("discipline, starts_at, competitions!inner(venue), entries(athlete_id)")
        .eq("id", eventId)
        .maybeSingle<{
          discipline: string;
          starts_at: string;
          competitions: { venue: "outdoor" | "indoor" };
          entries: { athlete_id: string }[];
        }>();
      if (event.error || !event.data) throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
      const { discipline, starts_at, competitions, entries } = event.data;
      const records = await client
        .from("athlete_records")
        .select(
          "athlete_id, kind, mark, mark_value, record_date, source, result_event_id, before_results",
        )
        .eq("discipline", discipline)
        .eq("surface", competitions.venue)
        .in("kind", ["pr", "sb"])
        .in(
          "athlete_id",
          entries.map((e) => e.athlete_id),
        )
        .returns<KnownRow[]>();
      if (records.error) throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
      return {
        day: new Date(starts_at).toISOString().slice(0, 10),
        records: records.data.flatMap((row) => {
          // A record this very event set: a corrected sheet is compared with what it replaced.
          const own = row.source === "results" && row.result_event_id === eventId;
          const record = own ? row.before_results?.record : row;
          if (!record) return [];
          return [
            {
              athleteId: row.athlete_id,
              kind: row.kind === "pr" ? ("pb" as const) : ("sb" as const),
              mark: record.mark,
              value: Number(record.mark_value),
              date: record.record_date,
            },
          ];
        }),
      };
    },

    async replace(eventId, lines) {
      const { error } = await client.rpc("admin_set_performances", {
        p_event: eventId,
        p_lines: lines.map((l) => ({
          athlete_id: l.athleteId,
          status: l.status,
          place: l.place,
          mark: l.mark,
          records: l.records,
        })),
      });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      // FT139: the event is cancelled (#2302).
      if (error.code === "FT139") return "cancelled";
      // 23503: an athlete is not on the start list.
      if (error.code === "23503") return "athlete_not_in_event";
      throw new UseCaseError("PERFORMANCES_UNAVAILABLE");
    },
  };
}
