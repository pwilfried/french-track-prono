import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { EveningStoryReader } from "@/application/evening-story";
import type { Place } from "@/domain/consensus";
import type { DisciplineFamily } from "@/domain/discipline";
import type { StoryCounts, StoryFinalCounts } from "@/domain/evening-story";
import type { EventGender } from "@/domain/event";

type CountsRow = {
  predictions: number;
  exact_places: number;
  perfect: number;
  athletes: {
    athlete_id: string;
    name: string;
    country_code: string;
    first: number;
    second: number;
    third: number;
    rank: 1 | 2 | 3 | null;
    without_odds: boolean;
  }[];
  others: Record<Place, number>;
  challenge: {
    podium: string[];
    points: number | null;
    players: number;
    beaten_by: number;
  } | null;
};

type FinalRow = {
  event_id: string;
  slug: string;
  discipline: string;
  family: DisciplineFamily;
  gender: EventGender;
  starts_at: string;
  lock_at: string;
  locked: boolean;
  cancelled: boolean;
  finished: boolean;
  counts: CountsRow | null;
};

type Row = { competition_name: string; players: number; finals: FinalRow[] };

const countsOf = (row: CountsRow): StoryCounts => ({
  predictions: row.predictions,
  exactPlaces: row.exact_places,
  perfect: row.perfect,
  athletes: row.athletes.map(({ athlete_id, country_code, without_odds, ...athlete }) => ({
    ...athlete,
    athleteId: athlete_id,
    countryCode: country_code,
    withoutOdds: without_odds,
  })),
  others: row.others,
  challenge: row.challenge && {
    podium: row.challenge.podium,
    points: row.challenge.points,
    players: row.challenge.players,
    beatenBy: row.challenge.beaten_by,
  },
});

const finalOf = (row: FinalRow): StoryFinalCounts => ({
  eventId: row.event_id,
  slug: row.slug,
  discipline: row.discipline,
  gender: row.gender,
  family: row.family,
  startsAt: row.starts_at,
  lockAt: row.lock_at,
  locked: row.locked,
  cancelled: row.cancelled,
  finished: row.finished,
  counts: row.counts && countsOf(row.counts),
});

/** A day that is not a date (22007, 22008), as typed in an address: no such evening. */
const NOT_A_DATE = ["22007", "22008"];

/** The client must carry the admin's session: `admin_evening_story()` checks who calls it. */
export function createSupabaseEveningStoryReader(client: SupabaseClient): EveningStoryReader {
  return {
    async read(competitionSlug, day) {
      const { data, error } = await client.rpc("admin_evening_story", {
        p_competition: competitionSlug,
        p_day: day,
      });
      if (error && NOT_A_DATE.includes(error.code)) return null;
      if (error) {
        throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "STORY_UNAVAILABLE", {
          cause: error.code,
        });
      }
      const row = data as Row | null;
      return (
        row && {
          competitionName: row.competition_name,
          players: row.players,
          finals: row.finals.map(finalOf),
        }
      );
    },
  };
}
