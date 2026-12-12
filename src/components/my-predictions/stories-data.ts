import type { MyFinal } from "@/application/my-predictions";
import type { DisciplineFamily } from "@/domain/discipline";

// Invented athletes and competitions, for the stories. 19:00 Paris on the evening of the stories.
export const storyNow = new Date("2027-06-25T17:00:00Z");
const at = (minutes: number) => new Date(storyNow.getTime() + minutes * 60_000).toISOString();

/** A final locking `minutes` after the stories' now, starting ten minutes later. */
export const storyFinal = (
  id: string,
  discipline: string,
  minutes: number,
  family: DisciplineFamily | null = "sprint",
  competition = "Meeting Démo",
): MyFinal => ({
  eventId: id,
  eventSlug: id,
  competitionSlug: competition.toLowerCase().replace(/\W+/g, "-"),
  competitionName: competition,
  discipline,
  gender: "F",
  family,
  startsAt: at(minutes + 10),
  lockAt: at(minutes),
});
