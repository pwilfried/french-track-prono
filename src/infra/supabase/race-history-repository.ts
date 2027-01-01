import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  AthleteRef,
  RaceHistoryRepository,
  RecordProposal,
} from "@/application/race-history";
import type { EventGender } from "@/domain/event";
import type { CountedLevel, MeetingKind, RaceLevel } from "@/domain/race-history";

import { readAll } from "./read-all";

type MeetingRow = {
  id: string;
  name: string;
  held_on: string;
  race_level: RaceLevel;
  source_kind: MeetingKind;
};

const summary = (row: MeetingRow) => ({
  meetingId: row.id,
  name: row.name,
  heldOn: row.held_on,
  level: row.race_level,
  kind: row.source_kind,
});

const MEETING_COLUMNS = "id, name, held_on, race_level, source_kind";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The races of the athletes (#1264), through the functions of 20261218190000_athlete_race_counts:
 * they refuse anyone but an admin of the app (42501) and write the admin log.
 */
export function createSupabaseRaceHistoryRepository(client: SupabaseClient): RaceHistoryRepository {
  const fail = (): never => {
    throw new UseCaseError("RACE_HISTORY_UNAVAILABLE");
  };
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await client.rpc(fn, args);
    if (!error) return "saved" as const;
    if (error.code === "42501") return "not_admin" as const;
    if (error.code === "P0002" || error.code === "FT004") return "unknown" as const;
    return fail();
  };
  return {
    async catalogue() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("admin_athletes")
          .select("id, slug, name, country_code, birth_date, gender")
          .order("id")
          .range(from, to)
          .returns<
            {
              id: string;
              slug: string;
              name: string;
              country_code: string;
              birth_date: string | null;
              gender: EventGender;
            }[]
          >(),
      );
      if (error) return fail();
      const variants = await readAll((from, to) =>
        client
          .from("athlete_name_variants")
          .select("athlete_id, name")
          .order("athlete_id")
          .order("name")
          .range(from, to)
          .returns<{ athlete_id: string; name: string }[]>(),
      );
      if (variants.error) return fail();
      const athletes = data.map((a) => ({
        athleteId: a.id,
        slug: a.slug,
        name: a.name,
        countryCode: a.country_code,
        birthDate: a.birth_date,
        gender: a.gender,
      }));
      const byId = new Map(athletes.map((a) => [a.athleteId, a]));
      // A variant is one more name of the same athlete: the link finds them by it.
      const extra = variants.data.flatMap((v) => {
        const a = byId.get(v.athlete_id);
        return a ? [{ ...a, name: v.name }] : [];
      });
      return [...athletes, ...extra];
    },
    async saveMeeting(meeting) {
      // One call, one transaction: the athletes, the variants and the meeting, or nothing (#2075).
      const who = (ref: AthleteRef) =>
        "athleteId" in ref ? { athlete: ref.athleteId } : { new: ref.created };
      const { data, error } = await client.rpc("admin_import_race_meeting", {
        p_meeting: meeting.meetingId,
        p_name: meeting.name,
        p_held_on: meeting.heldOn,
        p_level: meeting.level,
        p_kind: meeting.kind,
        p_entries: meeting.entries.map((e) => ({ ...who(e), event: e.event })),
        p_records: meeting.records.map((r) => ({
          ...who(r),
          discipline: r.discipline,
          kind: r.kind,
          mark: r.mark,
        })),
        p_athletes: (meeting.create ?? []).map((a) => ({
          index: a.index,
          name: a.name,
          country: a.countryCode,
          gender: a.gender,
          birth_date: a.birthDate,
          slug: a.slug,
        })),
        p_variants: (meeting.variants ?? []).map((v) => ({ athlete: v.athleteId, name: v.name })),
      });
      if (!error) return { meetingId: data as string };
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      if (error.code === "FT077") return "results_kept";
      if (error.code === "23505") return "duplicate";
      if (error.code === "22023") return "invalid";
      return fail();
    },
    async listMeetings() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("race_history_meetings")
          .select(MEETING_COLUMNS)
          .order("held_on", { ascending: false })
          .order("id")
          .range(from, to)
          .returns<MeetingRow[]>(),
      );
      if (error) return fail();
      return data.map(summary);
    },
    async findMeeting(meetingId) {
      if (!UUID.test(meetingId)) return null;
      const { data, error } = await client
        .from("race_history_meetings")
        .select(`${MEETING_COLUMNS}, race_history_entries(event, athletes(id, slug, name))`)
        .eq("id", meetingId)
        .maybeSingle<
          MeetingRow & {
            race_history_entries: {
              event: string;
              athletes: { id: string; slug: string; name: string };
            }[];
          }
        >();
      if (error) return fail();
      if (!data) return null;
      return {
        ...summary(data),
        entries: data.race_history_entries.map((e) => ({
          athleteId: e.athletes.id,
          slug: e.athletes.slug,
          name: e.athletes.name,
          event: e.event,
        })),
      };
    },
    deleteMeeting: (meetingId) =>
      UUID.test(meetingId)
        ? call("admin_delete_race_meeting", { p_meeting: meetingId })
        : Promise.resolve("unknown" as const),
    async undoImport(meetingId) {
      if (!UUID.test(meetingId)) return "unknown";
      const { error } = await client.rpc("admin_undo_meeting_import", { p_meeting: meetingId });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      if (error.code === "FT070") return "changed";
      return fail();
    },
    async counts(athleteId) {
      const { data, error } = await client.rpc("athlete_race_counts", { p_athlete: athleteId });
      if (error) return fail();
      const rows = (data ?? []) as {
        season: number;
        race_level: CountedLevel;
        history: number;
        game: number;
        adjustment: number;
      }[];
      return rows.map((r) => ({
        season: r.season,
        level: r.race_level,
        history: r.history,
        game: r.game,
        adjustment: r.adjustment,
      }));
    },
    async setCount(athleteId, season, level, count) {
      const outcome = await call("admin_set_athlete_race_count", {
        p_athlete: athleteId,
        p_season: season,
        p_level: level,
        p_count: count,
      });
      return outcome === "unknown" ? fail() : outcome;
    },
    async proposals(athleteId) {
      const { data, error } = await client
        .from("athlete_record_proposals")
        .select("discipline, kind, mark, race_history_meetings(name)")
        .eq("athlete_id", athleteId)
        .order("discipline")
        .order("kind")
        .returns<
          {
            discipline: string;
            kind: "pr" | "sb";
            mark: string;
            race_history_meetings: { name: string };
          }[]
        >();
      if (error) return fail();
      return (data ?? []).map(
        (p): RecordProposal => ({
          discipline: p.discipline,
          kind: p.kind,
          mark: p.mark,
          meetingName: p.race_history_meetings.name,
        }),
      );
    },
    async dismissProposal(athleteId, discipline, kind) {
      const outcome = await call("admin_dismiss_record_proposal", {
        p_athlete: athleteId,
        p_discipline: discipline,
        p_kind: kind,
      });
      return outcome === "unknown" ? fail() : outcome;
    },
    async competitionLevel(slug) {
      const { data, error } = await client
        .from("competitions")
        .select("id, race_level")
        .eq("slug", slug)
        .maybeSingle<{ id: string; race_level: RaceLevel }>();
      if (error) return fail();
      return data ? { competitionId: data.id, level: data.race_level } : null;
    },
    setCompetitionLevel: (competitionId, level) =>
      call("admin_set_competition_race_level", { p_competition: competitionId, p_level: level }),
  };
}
