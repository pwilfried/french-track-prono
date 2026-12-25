import type { NationalTeamRules } from "@/domain/national-team";
import { pickableByEvent, type PickableAthlete } from "@/domain/national-team-picks";

/** « Ma sélection » of a competition as the signed-in player reads it: its rules, their picks. */
export type MyNationalTeam = Omit<NationalTeamRules, "opensOn"> & {
  /** In the order they were picked. */
  picks: PickableAthlete[];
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

/** The player's team and whether it is locked; null while the game is not open. */
export function getMyNationalTeam(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      now: Date;
    }): Promise<(MyNationalTeam & { locked: boolean }) | null> {
      const mine = await ports.nationalTeams.find(input.competitionSlug);
      return mine && { ...mine, locked: Date.parse(mine.lockAt) <= input.now.getTime() };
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
