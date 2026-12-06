import { UseCaseError } from "@/application/errors";
import type { SeasonRepository } from "@/application/season";
import { DEFAULT_CUTOVER, type SeasonCutover } from "@/domain/season";

/**
 * Test double of the SeasonRepository port, with the rules of the database: everyone reads the
 * cutover, only an admin sets it, and each change leaves a line in the admin log.
 */
export function createInMemorySeasonStore(fixture: { admins?: string[] } = {}) {
  let cutover: SeasonCutover = DEFAULT_CUTOVER;
  const log: { adminId: string; from: SeasonCutover; to: SeasonCutover }[] = [];
  return {
    /** The admin log lines of the changes. */
    log: () => structuredClone(log),
    session(userId: string | null): SeasonRepository {
      return {
        async cutover() {
          return { ...cutover };
        },
        async setCutover(next) {
          if (!userId || !fixture.admins?.includes(userId)) throw new UseCaseError("NOT_ADMIN");
          log.push({ adminId: userId, from: cutover, to: { ...next } });
          cutover = { ...next };
        },
      };
    },
  };
}
