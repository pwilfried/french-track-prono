import { utcToParis } from "@/domain/competition";
import type { SelectedAthlete } from "@/domain/national-selection";
import type { NationalTeamRules } from "@/domain/national-team";
import { pickableByEvent, type PickableAthlete } from "@/domain/national-team-picks";

/** « Ma sélection » of a competition as the signed-in player reads it: its rules, their picks. */
export type MyNationalTeam = Omit<NationalTeamRules, "opensOn"> & {
  /** In the order they were picked. */
  picks: PickableAthlete[];
  /** Null until the real selection is published (#2343). */
  announcement: Announcement | null;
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

/**
 * Port: the signed-in player and « Ma sélection » (#2098), their own picks only. Real adapter =
 * Supabase (the player's session), fake = in memory.
 */
export interface NationalTeamRepository {
  /** Null while the game is not open (none, a draft, before its opening). */
  find(competitionSlug: string): Promise<MyNationalTeam | null>;
  /** The French athletes to pick from; none while the game is not open. */
  athletes(competitionSlug: string): Promise<PickableAthlete[]>;
  /** Picks an athlete or takes them out; the same change again does nothing. */
  setPick(competitionSlug: string, athleteId: string, picked: boolean): Promise<void>;
}

type Ports = { nationalTeams: NationalTeamRepository };

/**
 * The player's team and whether it is locked; a next announcement already past is left out. Null while the
 * game is not open.
 */
export function getMyNationalTeam(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      now: Date;
    }): Promise<(MyNationalTeam & { locked: boolean }) | null> {
      const mine = await ports.nationalTeams.find(input.competitionSlug);
      if (!mine) return null;
      const { announcement } = mine;
      const today = utcToParis(input.now.toISOString()).slice(0, 10);
      const nextOn =
        announcement?.nextOn && announcement.nextOn >= today ? announcement.nextOn : null;
      return {
        ...mine,
        announcement: announcement && { ...announcement, nextOn },
        locked: Date.parse(mine.lockAt) <= input.now.getTime(),
      };
    },
  };
}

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
