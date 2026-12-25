import { championshipGameState, type ChampionshipGameState } from "@/domain/championship-game";
import { checkPentathlon, type PentathlonDraft } from "@/domain/pentathlon";

import { UseCaseError, type ErrorCode } from "./errors";

/** A pentathlon as the back-office reads it. */
export type AdminPentathlon = PentathlonDraft & {
  publishedAt: string | null;
  /** The start of the competition's first event; null while it has none. */
  lockAt: string | null;
};

/**
 * Port: the pentathlon of a competition in the back-office (#2339). Admin with a second factor
 * only; once published, nothing changes. Real adapter = Supabase, fake = in memory.
 */
export interface PentathlonAdminRepository {
  /** Null while none was saved. */
  find(competitionSlug: string): Promise<AdminPentathlon | null>;
  /** Saves the draft, replacing the previous one. */
  save(competitionSlug: string, draft: PentathlonDraft): Promise<void>;
  publish(competitionSlug: string): Promise<void>;
}

/** A refused draft: the rule broken and the question at fault (1 to 5), when there is one. */
export class PentathlonCheckError extends UseCaseError {
  constructor(
    code: ErrorCode,
    readonly position?: number,
  ) {
    super(code);
  }
}

type Ports = { pentathlons: PentathlonAdminRepository };

/**
 * The page of the pentathlon: the saved one, or the proposed questions while there is none; and
 * its state for the line of the competition sheet.
 */
export function getPentathlonForAdmin(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      proposed: PentathlonDraft;
    }): Promise<{ state: ChampionshipGameState; pentathlon: AdminPentathlon }> {
      const saved = await ports.pentathlons.find(input.competitionSlug);
      return {
        state: championshipGameState(saved),
        pentathlon: saved ?? { ...input.proposed, publishedAt: null, lockAt: null },
      };
    },
  };
}

/** The state on the line of the competition sheet: to create, draft or published. */
export function getPentathlonState(ports: Ports) {
  return {
    execute: async (input: { competitionSlug: string }): Promise<ChampionshipGameState> =>
      championshipGameState(await ports.pentathlons.find(input.competitionSlug)),
  };
}

async function saveChecked(ports: Ports, competitionSlug: string, draft: PentathlonDraft) {
  const checked = checkPentathlon(draft);
  if ("error" in checked) throw new PentathlonCheckError(checked.error, checked.position);
  await ports.pentathlons.save(competitionSlug, checked);
}

/** « Enregistrer le brouillon » (and « Voir comme un joueur », which saves first). */
export function savePentathlon(ports: Ports) {
  return {
    execute: (input: { competitionSlug: string; draft: PentathlonDraft }) =>
      saveChecked(ports, input.competitionSlug, input.draft),
  };
}

/** « Publier le pentathlon »: saves what is on screen, then freezes it. */
export function publishPentathlon(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; draft: PentathlonDraft }) {
      await saveChecked(ports, input.competitionSlug, input.draft);
      await ports.pentathlons.publish(input.competitionSlug);
    },
  };
}
