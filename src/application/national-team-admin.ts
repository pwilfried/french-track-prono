import { championshipGameState, type ChampionshipGameState } from "@/domain/championship-game";
import {
  checkNationalTeam,
  defaultNationalTeam,
  type FrenchAthletes,
  type NationalTeamRules,
} from "@/domain/national-team";

import { UseCaseError } from "./errors";

/** « Ma sélection » of a competition as the back-office reads it. */
export type AdminNationalTeam = NationalTeamRules & { publishedAt: string | null };

/**
 * Port: the rules of « Ma sélection » in the back-office (#2342). Admin with a second factor only;
 * once published, nothing changes. Real adapter = Supabase, fake = in memory.
 */
export interface NationalTeamAdminRepository {
  /** The game (null while none was saved), and the French athletes a player could pick. */
  find(
    competitionSlug: string,
  ): Promise<{ game: AdminNationalTeam | null; french: FrenchAthletes }>;
  /** Saves the draft, replacing the previous one. */
  save(competitionSlug: string, rules: NationalTeamRules): Promise<void>;
  publish(competitionSlug: string): Promise<void>;
}

type Ports = { nationalTeams: NationalTeamAdminRepository };

/** The settings page: the saved rules, or the proposed ones while there are none. */
export function getNationalTeamForAdmin(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; startsOn: string }): Promise<{
      state: ChampionshipGameState;
      game: AdminNationalTeam;
      french: FrenchAthletes;
    }> {
      const { game, french } = await ports.nationalTeams.find(input.competitionSlug);
      return {
        state: championshipGameState(game),
        game: game ?? { ...defaultNationalTeam(input.startsOn), publishedAt: null },
        french,
      };
    },
  };
}

/** The state on the line of the competition sheet: to create, draft or published. */
export function getNationalTeamState(ports: Ports) {
  return {
    execute: async (input: { competitionSlug: string }): Promise<ChampionshipGameState> =>
      championshipGameState((await ports.nationalTeams.find(input.competitionSlug)).game),
  };
}

type Input = { competitionSlug: string; rules: NationalTeamRules };

/** « Enregistrer le brouillon ». */
export function saveNationalTeam(ports: Ports) {
  return {
    async execute(input: Input) {
      const refusal = checkNationalTeam(input.rules);
      if (refusal) throw new UseCaseError(refusal);
      await ports.nationalTeams.save(input.competitionSlug, input.rules);
    },
  };
}

/** « Publier Ma sélection »: saves what is on screen, then freezes it. */
export function publishNationalTeam(ports: Ports) {
  return {
    async execute(input: Input) {
      await saveNationalTeam(ports).execute(input);
      await ports.nationalTeams.publish(input.competitionSlug);
    },
  };
}
