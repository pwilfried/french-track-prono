import {
  ATHLETES_PAGE_SIZE,
  CHEAP_PRICE,
  effectiveSort,
  familiesOf,
  participationBySeason,
  referenceSeason,
  type AthleteListFilters,
  type AthleteListItem,
  type AthleteSort,
  type LevelParticipation,
  type SeasonParticipationView,
} from "@/domain/athlete-list";
import type { DisciplineFamily } from "@/domain/discipline";
import { GAMES_BEFORE_CURRENT_SEASON } from "@/domain/manager-price";
import type { CountedLevel } from "@/domain/race-history";

/** What the database filters, sorts and cuts (#1345). */
export type AthleteListQuery = {
  query: string;
  /** Empty: every family. */
  families: DisciplineFamily[];
  sex: "F" | "M" | null;
  france: boolean | null;
  level: CountedLevel | null;
  regular: boolean;
  maxPrice: number | null;
  sort: AthleteSort;
  limit: number;
  offset: number;
};

export type GameSeason = { currentSeason: number; gamesPlayed: number };

/**
 * Port: the athletes of the game as anyone sees them (#1345), only the columns shown. Real
 * adapter = Supabase (public functions), fake = in memory.
 */
export interface AthleteDirectory {
  /** One page of the athletes with a Manager price, and how many match in all. */
  list(query: AthleteListQuery): Promise<{ items: AthleteListItem[]; total: number }>;
  /** The participation of an athlete by season and level, the current season and the two before. */
  participation(athleteId: string): Promise<LevelParticipation[]>;
  /** The current season and the classed competitions of the game already over in it. */
  gameSeason(): Promise<GameSeason>;
}

export type AthletePage = {
  items: AthleteListItem[];
  total: number;
  /** The season the participation is read in. */
  season: number;
  /** More athletes match than the list shows. */
  more: boolean;
};

/** The Athletes view: the first `page × 20` athletes matching the filters of the URL. */
export function browseAthletes(ports: { athletes: AthleteDirectory }) {
  return {
    async execute(filters: AthleteListFilters): Promise<AthletePage> {
      const [page, season] = await Promise.all([
        ports.athletes.list({
          query: filters.query,
          families: familiesOf(filters.animals),
          sex: filters.sex,
          france: filters.france,
          level: filters.level,
          regular: filters.regular,
          maxPrice: filters.cheap ? CHEAP_PRICE : null,
          sort: effectiveSort(filters),
          limit: filters.page * ATHLETES_PAGE_SIZE,
          offset: 0,
        }),
        ports.athletes.gameSeason(),
      ]);
      return {
        ...page,
        season: referenceSeason(
          season.currentSeason,
          season.gamesPlayed,
          GAMES_BEFORE_CURRENT_SEASON,
        ),
        more: page.total > page.items.length,
      };
    },
  };
}

export type AthleteSeasons = {
  /** The current season and the three before it, oldest first: the tabs of the page (#1951). */
  seasons: SeasonParticipationView[];
  currentSeason: number;
  gamesPlayed: number;
  /** The season the Manager price reads the participation in. */
  referenceSeason: number;
};

/** The participation block of the athlete page: a % per level and per season (#1345). */
export function getAthleteSeasons(ports: { athletes: AthleteDirectory }) {
  return {
    async execute(input: { athleteId: string }): Promise<AthleteSeasons> {
      const [rows, season] = await Promise.all([
        ports.athletes.participation(input.athleteId),
        ports.athletes.gameSeason(),
      ]);
      const { currentSeason, gamesPlayed } = season;
      return {
        seasons: participationBySeason(
          rows,
          [3, 2, 1, 0].map((back) => currentSeason - back),
        ),
        currentSeason,
        gamesPlayed,
        referenceSeason: referenceSeason(currentSeason, gamesPlayed, GAMES_BEFORE_CURRENT_SEASON),
      };
    },
  };
}
