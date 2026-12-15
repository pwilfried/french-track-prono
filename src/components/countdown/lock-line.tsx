"use client";

import { messages } from "@/app/messages.fr";
import { TIME_ZONE } from "@/domain/competition";
import { lockLabel, splitDuration } from "@/domain/countdown";
import { cn } from "@/lib/utils";

import { useNow } from "./use-now";

const day = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});
const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/**
 * When an event locks, in words (#546): its day and hour more than 24 hours ahead, else the time
 * left, in red from one hour before; `timeLeft` always says the time left. It ticks every second
 * unless `now` is given.
 */
export function LockLine({
  lockAt,
  now,
  timeLeft = false,
  game = false,
}: {
  lockAt: string;
  now?: Date;
  timeLeft?: boolean;
  /** The game direction (#1614): « Ferme dans 48 min », red from one hour before. */
  game?: boolean;
}) {
  const label = lockLabel(useNow(now), lockAt, { timeLeft });
  const at = new Date(lockAt);
  const text =
    label.kind === "locked"
      ? messages.countdown.locked
      : label.kind === "on"
        ? messages.events.locksOn(day.format(at), hour.format(at))
        : (game ? messages.events.closesIn : messages.events.locksIn)(
            messages.countdown.duration(splitDuration(label.seconds)),
          );
  return (
    <span
      suppressHydrationWarning
      className={cn(
        label.kind === "in" &&
          label.urgent &&
          (game ? "font-bold text-game-alert-text" : "font-bold text-accent-text"),
      )}
    >
      {text}
    </span>
  );
}
