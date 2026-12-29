import { TIME_ZONE } from "@/domain/competition";
import { isNight } from "@/domain/evening-date";

const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const day = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  timeZone: TIME_ZONE,
});

/**
 * The hour of an event listed under its evening: « 20:40 », and with its true day after midnight,
 * « jeu. 7 05:00 » (#3054), as the evening it is under began the day before.
 */
export function eveningHour(startsAt: string): string {
  const start = new Date(startsAt);
  return isNight(startsAt) ? `${day.format(start)} ${hour.format(start)}` : hour.format(start);
}
