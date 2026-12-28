import { eveningStory, type EveningCounts, type EveningStory } from "@/domain/evening-story";

import { UseCaseError } from "./errors";

/**
 * Port: the counts of one evening of a competition (#2619). Real adapter = Supabase
 * (`admin_evening_story()`, the admin's own session), fake = in memory. `day` is the competition day
 * (YYYY-MM-DD, `competitionDay`). Null when there is no final to tell: unknown or draft
 * competition, or no final that day. A caller who is not an admin gets UseCaseError NOT_ADMIN; a
 * failed read, STORY_UNAVAILABLE.
 */
export interface EveningStoryReader {
  read(competitionSlug: string, day: string): Promise<EveningCounts | null>;
}

/** The figures of the « Stories » images of an evening, or why each one waits. */
export function getEveningStory(ports: { story: EveningStoryReader }) {
  return {
    async execute(input: { competitionSlug: string; day: string }): Promise<EveningStory> {
      const counts = await ports.story.read(input.competitionSlug, input.day);
      if (!counts) throw new UseCaseError("STORY_EVENING_UNKNOWN");
      return eveningStory(counts);
    },
  };
}
