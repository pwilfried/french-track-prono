import type { EventGender, EventStatus } from "@/domain/event";
import type { Lap, Round } from "@/domain/rounds";

/** What places an event among the rounds of its race. */
export const LAP_COLUMNS =
  "id, slug, status, round, parent_id, competition_id, discipline, gender, starts_at";

export type LapRow = {
  id: string;
  slug: string;
  status: EventStatus;
  round: Round;
  parent_id: string | null;
  competition_id: string;
  discipline: string;
  gender: EventGender;
  starts_at: string;
};

export type RaceEvent = Lap & { slug: string; status: EventStatus; startsAt: string };

export const toLap = (row: LapRow): RaceEvent => ({
  id: row.id,
  slug: row.slug,
  status: row.status,
  round: row.round,
  parentId: row.parent_id,
  competitionId: row.competition_id,
  discipline: row.discipline,
  gender: row.gender,
  startsAt: new Date(row.starts_at).toISOString(),
});
