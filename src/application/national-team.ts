import type { Outfit } from "@/domain/outfit";
import { isLocked } from "@/domain/championship-game";
import { competitionDay, parisDay } from "@/domain/competition";
import type { SelectedAthlete } from "@/domain/national-selection";
import type { NationalTeamRules } from "@/domain/national-team";
import type { FrenchFinalist } from "@/domain/national-team-finals";
import { pickableByEvent, type PickableAthlete } from "@/domain/national-team-picks";

import type { ChampionshipRankedLine, ChampionshipRanking } from "./championship-ranking";

/** « Ma sélection » of a competition as the signed-in player reads it: its rules, their picks. */
export type MyNationalTeam = Omit<NationalTeamRules, "opensOn"> & {
  /** In the order they were picked. */
  picks: PickableAthlete[];
  /** Null until the real selection is published (#2343). */
  announcement: Announcement | null;
  /** The last day of the championship (YYYY-MM-DD). */
  endsOn: string;
  /** The French athletes in the first eight of the finals so far (#2344); none before the lock. */
  finals: FrenchFinalist[];
};

/** The announcement as a player reads it: the points of their own athletes, one share only. */
export type Announcement = {
  /** YYYY-MM-DD: the last announcement, and the next one when there is one. */
  announcedOn: string;
  nextOn: string | null;
  /** The player's athletes who are really selected. */
  selected: SelectedAthlete[];
  /** « Le grand absent », with the share of the players who picked them, in percent. */
  greatAbsent: (PickableAthlete & { percent: number }) | null;
};

/** A player ranked: `playerId` in the ranking of a league only, to open their team. */
export type NationalTeamRankedLine = ChampionshipRankedLine & { playerId: string | null };
export type NationalTeamRanking = ChampionshipRanking<NationalTeamRankedLine>;

/** A league of the player: their place between its members (null: not ranked), and how many are. */
export type NationalTeamLeague = {
  leagueId: string;
  name: string;
  rank: number | null;
  players: number;
};

/** The team of a member of one of the player's leagues, once locked. */
export type LeagueMateTeam = { pseudo: string; outfit: Outfit; picks: PickableAthlete[] };

/**
 * Port: the signed-in player and « Ma sélection » (#2098): their own picks, the ranking, and the
 * teams of the members of their leagues (#2344). Real adapter = Supabase (the player's session),
 * fake = in memory.
 */
export interface NationalTeamRepository {
  /** Null while the game is not open (none, a draft, before its opening). */
  find(competitionSlug: string): Promise<MyNationalTeam | null>;
  /** The French athletes to pick from; none while the game is not open. */
  athletes(competitionSlug: string): Promise<PickableAthlete[]>;
  /** Picks an athlete or takes them out; the same change again does nothing. */
  setPick(competitionSlug: string, athleteId: string, picked: boolean): Promise<void>;
  /**
   * The players ranked `offset + 1` to `offset + limit`, plus the reader's own line; of a league,
   * its members only, refused (NOT_LEAGUE_MEMBER) to who is not one. Empty until there is a point
   * to give: the real selection, or a French athlete placed in a final.
   */
  ranking(
    competitionSlug: string,
    query: { leagueId: string | null; offset: number; limit: number },
  ): Promise<NationalTeamRanking>;
  /** The leagues of the player, by name; none while there is no ranking. */
  leagues(competitionSlug: string): Promise<NationalTeamLeague[]>;
  /**
   * The team of a member of a league, refused (NOT_LEAGUE_MEMBER) to who is not one. Null before
   * the lock, for who is not in the league, and for who picked nobody.
   */
  teamOf(
    competitionSlug: string,
    leagueId: string,
    playerId: string,
  ): Promise<LeagueMateTeam | null>;
}

type Ports = { nationalTeams: NationalTeamRepository };

/** The player's team, where the championship is, and whether there is a ranking. */
export type NationalTeamState = MyNationalTeam & {
  locked: boolean;
  /** The last day of the championship is behind, as for the trophies: the points are final. */
  over: boolean;
  /** There is something to rank the players on, as in the database (private.ranked_national_team). */
  ranked: boolean;
};

/**
 * The player's team and where it stands; a next announcement already past is left out. Null while
 * the game is not open.
 */
export function getMyNationalTeam(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      now: Date;
    }): Promise<NationalTeamState | null> {
      const mine = await ports.nationalTeams.find(input.competitionSlug);
      if (!mine) return null;
      const { announcement } = mine;
      const today = parisDay(input.now.toISOString());
      const nextOn =
        announcement?.nextOn && announcement.nextOn >= today ? announcement.nextOn : null;
      return {
        ...mine,
        announcement: announcement && { ...announcement, nextOn },
        locked: isLocked(mine.lockAt, input.now),
        over: mine.endsOn < competitionDay(input.now.toISOString()),
        ranked: announcement !== null || mine.finals.some((f) => !f.team),
      };
    },
  };
}

/** The summary takes over from the announcement: a French finalist, or the championship is over. */
export const inFinals = (team: Pick<NationalTeamState, "locked" | "over" | "finals">) =>
  team.locked && (team.over || team.finals.some((f) => !f.team));

/** « Athlètes français »: everyone a player can pick, by event. */
export function listPickableAthletes(ports: Ports) {
  return {
    execute: async (input: { competitionSlug: string }): Promise<PickableAthlete[]> =>
      pickableByEvent(await ports.nationalTeams.athletes(input.competitionSlug)),
  };
}

/** Each pick is saved on its own; the database checks the opening, the lock and the limits. */
export function setNationalTeamPick(ports: Ports) {
  return {
    execute: (input: { competitionSlug: string; athleteId: string; picked: boolean }) =>
      ports.nationalTeams.setPick(input.competitionSlug, input.athleteId, input.picked),
  };
}
