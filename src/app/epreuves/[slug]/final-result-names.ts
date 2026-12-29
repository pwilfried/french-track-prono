import { podiumNames, type EventDetail } from "@/domain/event";
import { OTHER_ATHLETE } from "@/domain/podium-draft";

import { messages } from "../../messages.fr";

/** The name of an athlete of the event's start list or who left it, « Autre athlète » for the odds' other. */
export function nameOfAthlete(event: Pick<EventDetail, "entries" | "withdrawn">) {
  const names = podiumNames(event);
  names.set(OTHER_ATHLETE, messages.picker.other);
  return (athleteId: string) => names.get(athleteId) ?? "?";
}
