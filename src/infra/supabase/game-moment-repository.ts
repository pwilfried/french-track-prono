import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { GameMomentRepository } from "@/application/game-moments";
import { ANIMALS, type Animal } from "@/domain/band";
import { bibOf } from "@/domain/bib";
import {
  isGameMomentKind,
  type Contender,
  type GameEvening,
  type GameMoment,
  type ShownGameMoment,
} from "@/domain/game-moments";

type ContenderRow = { id: string; points: number | string; rank: number };
type StandingRow = { before: ContenderRow[]; after: ContenderRow[] };

type EveningRow = {
  day: string;
  first_of_season: boolean;
  general: StandingRow;
  families: ({ animal: string; players: number } & StandingRow)[];
  clubs: StandingRow;
  podiums: { event_id: string; predictions: number; finders: number }[];
};

type PodiumRow = {
  pseudo: string;
  bib_number: number;
  bib_color: string;
  points: number | string;
  rank: number;
  is_me: boolean;
};

type MomentRow = {
  key: string;
  kind: string;
  day: string;
  competition_name: string | null;
  competition_slug: string | null;
  event_slug: string | null;
  discipline: string | null;
  gender: string | null;
  pseudo: string | null;
  bib_number: number | null;
  bib_color: string | null;
  other_pseudo: string | null;
  club_name: string | null;
  other_club_name: string | null;
  animal: string | null;
  data: { points?: number; other_points?: number; finders?: number; predictions?: number };
  is_me: boolean;
  season: number | null;
  podium: PodiumRow[] | null;
};

const isAnimal = (value: string | null): value is Animal =>
  value !== null && (ANIMALS as readonly string[]).includes(value);

const contenders = (rows: ContenderRow[]): Contender[] =>
  rows.map((r) => ({ id: r.id, points: Number(r.points), rank: r.rank }));

const standing = (row: StandingRow) => ({
  before: contenders(row.before),
  after: contenders(row.after),
});

function eveningOf(row: EveningRow): GameEvening {
  return {
    day: row.day,
    firstOfSeason: row.first_of_season,
    general: standing(row.general),
    families: row.families.flatMap((f) =>
      isAnimal(f.animal) ? [{ animal: f.animal, players: f.players, standing: standing(f) }] : [],
    ),
    clubs: standing(row.clubs),
    podiums: row.podiums.map((p) => ({
      eventId: p.event_id,
      predictions: p.predictions,
      finders: p.finders,
    })),
  };
}

/** A moment as the publication stores it: the club moments name clubs, the others players. */
function storedOf(m: GameMoment) {
  const club = m.kind === "club_leader" || m.kind === "season_club";
  return {
    key: m.key,
    kind: m.kind,
    day: m.day,
    ...(m.eventId ? { event_id: m.eventId } : {}),
    ...(m.animal ? { animal: m.animal } : {}),
    ...(m.subjectId ? { [club ? "club_id" : "user_id"]: m.subjectId } : {}),
    ...(m.otherId ? { [club ? "other_club_id" : "other_user_id"]: m.otherId } : {}),
    data: {
      ...(m.points !== undefined ? { points: m.points } : {}),
      ...(m.otherPoints !== undefined ? { other_points: m.otherPoints } : {}),
      ...(m.finders !== undefined ? { finders: m.finders, predictions: m.predictions } : {}),
      ...(m.podium
        ? {
            podium: m.podium.map((c) => ({ user_id: c.id, points: c.points, rank: c.rank })),
          }
        : {}),
    },
  };
}

const isGender = (gender: string | null): gender is "F" | "M" | "X" =>
  gender === "F" || gender === "M" || gender === "X";

function shownOf(row: MomentRow): ShownGameMoment[] {
  if (!isGameMomentKind(row.kind)) return [];
  const d = row.data;
  return [
    {
      key: row.key,
      kind: row.kind,
      day: row.day,
      ...(row.competition_name && row.competition_slug
        ? { competitionName: row.competition_name, competitionSlug: row.competition_slug }
        : {}),
      isMe: row.is_me,
      ...(row.pseudo && row.bib_number !== null && row.bib_color !== null
        ? { pseudo: row.pseudo, bib: bibOf(row.bib_number, row.bib_color) }
        : {}),
      ...(d.points !== undefined ? { points: d.points } : {}),
      ...(row.other_pseudo ? { otherPseudo: row.other_pseudo } : {}),
      ...(d.other_points !== undefined && (row.other_pseudo || row.other_club_name)
        ? { otherPoints: d.other_points }
        : {}),
      ...(row.club_name ? { clubName: row.club_name } : {}),
      ...(row.other_club_name ? { otherClubName: row.other_club_name } : {}),
      ...(isAnimal(row.animal) ? { animal: row.animal } : {}),
      ...(row.event_slug ? { eventSlug: row.event_slug } : {}),
      ...(row.discipline ? { discipline: row.discipline } : {}),
      ...(isGender(row.gender) ? { gender: row.gender } : {}),
      ...(d.finders !== undefined ? { finders: d.finders, predictions: d.predictions } : {}),
      ...(row.season !== null ? { season: row.season } : {}),
      ...(row.podium
        ? {
            podium: row.podium.map((p) => ({
              pseudo: p.pseudo,
              bib: bibOf(p.bib_number, p.bib_color),
              points: Number(p.points),
              rank: p.rank,
              isMe: p.is_me,
            })),
          }
        : {}),
    },
  ];
}

const notAdmin = (error: { code?: string } | null) => error?.code === "42501";

/**
 * The big moments of the game (#1992): admin_game_evenings and admin_publish_game_moments for the
 * computation of points, admin_game_season and admin_publish_season_moments for the draw of the
 * trophies, game_moments for the players, which never gives a player's id.
 */
export function createSupabaseGameMomentRepository(client: SupabaseClient): GameMomentRepository {
  return {
    async evenings(competitionSlug) {
      const { data, error } = await client.rpc("admin_game_evenings", {
        p_competition: competitionSlug,
      });
      if (notAdmin(error)) return "not_admin";
      if (error) throw new UseCaseError("COMMUNITY_UNAVAILABLE");
      return ((data ?? []) as EveningRow[]).map(eveningOf);
    },

    async publish(competitionSlug, days, moments) {
      const { data, error } = await client.rpc("admin_publish_game_moments", {
        p_competition: competitionSlug,
        p_days: days,
        p_moments: moments.map(storedOf),
      });
      if (notAdmin(error)) return "not_admin";
      if (error) throw new UseCaseError("COMMUNITY_UNAVAILABLE");
      return data as number;
    },

    async season(season) {
      const { data, error } = await client.rpc("admin_game_season", { p_season: season });
      if (notAdmin(error)) return "not_admin";
      if (error) throw new UseCaseError("COMMUNITY_UNAVAILABLE");
      const row = data as { podium: ContenderRow[]; clubs: ContenderRow[] };
      return { podium: contenders(row.podium), clubs: contenders(row.clubs) };
    },

    async publishSeason(season, moments) {
      const { data, error } = await client.rpc("admin_publish_season_moments", {
        p_season: season,
        p_moments: moments.map(storedOf),
      });
      if (notAdmin(error)) return "not_admin";
      if (error) throw new UseCaseError("COMMUNITY_UNAVAILABLE");
      return data as number;
    },

    async latest() {
      const { data, error } = await client.rpc("game_moments");
      if (error) throw new UseCaseError("COMMUNITY_UNAVAILABLE");
      return ((data ?? []) as MomentRow[]).flatMap(shownOf);
    },
  };
}
