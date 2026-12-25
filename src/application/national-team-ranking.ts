import { compareTeams } from "@/domain/national-team-finals";
import type { PickableAthlete } from "@/domain/national-team-picks";

import { CHAMPIONSHIP_PODIUM } from "./championship-ranking";
import type {
  LeagueMateTeam,
  NationalTeamLeague,
  NationalTeamRanking,
  NationalTeamRepository,
} from "./national-team";
import { RANKING_PAGE_SIZE } from "./ranking-page";

type Ports<Methods extends keyof NationalTeamRepository> = {
  nationalTeams: Pick<NationalTeamRepository, Methods>;
};

/** The most lines « Voir plus » goes to; the database has the same bound. */
export const NATIONAL_TEAM_LINES_MAX = 1000;

/** The lines to show: a whole number of pages, at least one. */
const linesShown = (asked: number) =>
  Number.isInteger(asked) && asked > RANKING_PAGE_SIZE
    ? Math.min(Math.ceil(asked / RANKING_PAGE_SIZE) * RANKING_PAGE_SIZE, NATIONAL_TEAM_LINES_MAX)
    : RANKING_PAGE_SIZE;

export type NationalTeamRankingPage = {
  /** For the menu; empty without a league. */
  leagues: NationalTeamLeague[];
  /** The league shown; null: every player. */
  league: NationalTeamLeague | null;
  /** The first lines, plus the reader's own. */
  ranking: NationalTeamRanking;
  /** How many lines « Voir plus » asks for; null when there are no more. */
  more: number | null;
};

/**
 * « Classement » of « Ma sélection » (#2344): every player, or one of the reader's leagues. A league
 * that is not theirs shows every player.
 */
export function getNationalTeamRankingPage(ports: Ports<"ranking" | "leagues">) {
  return {
    async execute(input: {
      competitionSlug: string;
      leagueId: string | null;
      /** How many lines are asked for (`?voir=`). */
      shown: number;
    }): Promise<NationalTeamRankingPage> {
      const limit = linesShown(input.shown);
      const leagues = await ports.nationalTeams.leagues(input.competitionSlug);
      const league = leagues.find((l) => l.leagueId === input.leagueId) ?? null;
      const ranking = await ports.nationalTeams.ranking(input.competitionSlug, {
        leagueId: league?.leagueId ?? null,
        offset: 0,
        limit,
      });
      const more =
        ranking.players > limit && limit < NATIONAL_TEAM_LINES_MAX
          ? limit + RANKING_PAGE_SIZE
          : null;
      return { leagues, league, ranking, more };
    },
  };
}

/** The first three, the reader's own line and their leagues, for the summary (#2344). */
export function getNationalTeamPodium(ports: Ports<"ranking" | "leagues">) {
  return {
    async execute(input: { competitionSlug: string }) {
      const [ranking, leagues] = await Promise.all([
        ports.nationalTeams.ranking(input.competitionSlug, {
          leagueId: null,
          offset: 0,
          limit: CHAMPIONSHIP_PODIUM,
        }),
        ports.nationalTeams.leagues(input.competitionSlug),
      ]);
      return { ranking, league: bestLeague(leagues) };
    },
  };
}

/** The league the summary names: the player's best place, the largest league on a tie. */
export function bestLeague(
  leagues: readonly NationalTeamLeague[],
): (NationalTeamLeague & { rank: number }) | null {
  const [best] = leagues
    .flatMap((l) => (l.rank !== null && l.players > 1 ? [{ ...l, rank: l.rank }] : []))
    .sort((a, b) => a.rank - b.rank || b.players - a.players);
  return best ?? null;
}

export type ComparedTeams = Omit<LeagueMateTeam, "picks"> & {
  common: PickableAthlete[];
  theirs: PickableAthlete[];
  mine: PickableAthlete[];
};

/** The team of a league mate next to the player's own (#2344); null when it is not readable. */
export function getNationalTeamMate(ports: Ports<"teamOf" | "find">) {
  return {
    async execute(input: {
      competitionSlug: string;
      leagueId: string;
      playerId: string;
    }): Promise<ComparedTeams | null> {
      const { competitionSlug, leagueId, playerId } = input;
      const [mate, me] = await Promise.all([
        ports.nationalTeams.teamOf(competitionSlug, leagueId, playerId),
        ports.nationalTeams.find(competitionSlug),
      ]);
      if (!mate) return null;
      const { picks, ...player } = mate;
      return { ...player, ...compareTeams(me?.picks ?? [], picks) };
    },
  };
}
