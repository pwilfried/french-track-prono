import type { AdminPlayer } from "@/application/player-moderation";
import { daysBetween, parisDay, TIME_ZONE, utcToParis } from "@/domain/competition";

import { messages } from "../../messages.fr";

const text = messages.adminPlayers;
const day = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

/** « 2 nov. 2026 », Paris time. */
export const dayLabel = (iso: string) => day.format(new Date(iso));

/** A line of the list, its dates already written: the server and the browser say the same. */
export type PlayerRow = AdminPlayer & { joinedLabel: string; activityLabel: string };

/** « Hier », « Il y a 3 j »: days of the calendar, in Paris. */
export function sinceLabel(iso: string, now: Date): string {
  const days = daysBetween(parisDay(iso), parisDay(now.toISOString()));
  return days <= 0 ? text.today : days === 1 ? text.yesterday : text.daysAgo(days);
}

/** « hier à 21:40 », Paris time. */
export const momentLabel = (iso: string, now: Date) =>
  text.file.support.at(sinceLabel(iso, now).toLowerCase(), utcToParis(iso).slice(11, 16));

export const playerRow = (player: AdminPlayer): PlayerRow => ({
  ...player,
  joinedLabel: dayLabel(player.joinedAt),
  activityLabel: sinceLabel(player.lastActiveAt, new Date()),
});
