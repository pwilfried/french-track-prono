import type { AdminPlayer } from "@/application/player-moderation";
import { TIME_ZONE } from "@/domain/competition";

import { messages } from "../../messages.fr";

const text = messages.adminPlayers;
const DAY = 24 * 60 * 60 * 1000;
const day = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

/** A line of the list, its dates already written: the server and the browser say the same. */
export type PlayerRow = AdminPlayer & { joinedLabel: string; activityLabel: string };

function activityLabel(now: number, iso: string): string {
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  return days <= 0 ? text.today : days === 1 ? text.yesterday : text.daysAgo(days);
}

export const playerRow = (player: AdminPlayer): PlayerRow => ({
  ...player,
  joinedLabel: day.format(new Date(player.joinedAt)),
  activityLabel: activityLabel(Date.now(), player.lastActiveAt),
});
