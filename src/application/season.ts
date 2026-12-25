import { DEFAULT_CUTOVER, isCutover, type SeasonCutover } from "@/domain/season";

import { UseCaseError } from "./errors";

/**
 * Port: the cutover of the athletics season (#1225), one for the whole game. Real adapter =
 * Supabase (everyone reads it, only an admin of the app sets it, with a line in the admin log);
 * fake = in memory.
 */
export interface SeasonRepository {
  cutover(): Promise<SeasonCutover>;
  /** Admin only. */
  setCutover(cutover: SeasonCutover): Promise<void>;
}

/** The cutover of the season; the default one (1 October) when it cannot be read. */
export function getSeasonCutover(ports: { seasons: Pick<SeasonRepository, "cutover"> }) {
  return {
    async execute(): Promise<SeasonCutover> {
      try {
        return await ports.seasons.cutover();
      } catch (error) {
        if (error instanceof UseCaseError) return DEFAULT_CUTOVER;
        throw error;
      }
    },
  };
}

/** Sets the cutover of the season (admins of the app only): a real day from July to December. */
export function setSeasonCutover(ports: { seasons: SeasonRepository }) {
  return {
    async execute(input: SeasonCutover): Promise<void> {
      if (!isCutover(input)) throw new UseCaseError("SEASON_CUTOVER_INVALID");
      await ports.seasons.setCutover({ month: input.month, day: input.day });
    },
  };
}
