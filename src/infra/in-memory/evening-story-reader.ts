import { UseCaseError } from "@/application/errors";
import type { EveningStoryReader } from "@/application/evening-story";
import type { EveningCounts } from "@/domain/evening-story";

/** Test double of the EveningStoryReader port (#2619): evenings set by hand, by slug then day. */
export function createInMemoryEveningStoryStore(
  evenings: Record<string, Record<string, EveningCounts>> = {},
) {
  return {
    reader(session: { admin: boolean }): EveningStoryReader {
      return {
        async read(competitionSlug, day) {
          if (!session.admin) throw new UseCaseError("NOT_ADMIN");
          return structuredClone(evenings[competitionSlug]?.[day] ?? null);
        },
      };
    },
  };
}
