"use client";

import { messages } from "@/app/messages.fr";
import { bigCountdownParts } from "@/domain/competition-page";
import { countdown } from "@/domain/countdown";

import { useNow } from "./use-now";

const text = messages.competitionPage;

/**
 * The big countdown on the track of a competition page (#2103): days, hours and minutes, or
 * minutes and seconds in the last hour, then the event it aims at. The ticking figures are hidden
 * from screen readers, which read the lock time once. `now` freezes it (stories, screenshots).
 */
export function TrackCountdown({
  lockAt,
  line,
  allPosed = false,
  now,
}: {
  lockAt: string;
  /** « Javelot femmes, samedi à 20:30 ». */
  line: string;
  /** Every open event is predicted: the countdown runs to the next lock. */
  allPosed?: boolean;
  now?: Date;
}) {
  const state = countdown(useNow(now), lockAt);
  const seconds = state.phase === "open" ? state.remainingSeconds : 0;
  const parts = bigCountdownParts(seconds);
  return (
    <div data-testid="track-countdown" className="-mx-4 bg-game-tartan text-white">
      <p aria-hidden="true" className="px-4 py-2 text-sm font-bold">
        {allPosed ? text.nextLock : text.playIn}
      </p>
      <div
        aria-hidden="true"
        className="grid auto-cols-fr grid-flow-col divide-x-2 divide-white/70 border-y-2 border-white/70"
      >
        {parts.map(({ unit, value }) => (
          <span key={unit} className="flex flex-col items-center py-2">
            <span
              suppressHydrationWarning
              className="font-game text-5xl leading-none font-black tabular-nums"
            >
              {String(value).padStart(2, "0")}
            </span>
            <span className="text-sm font-bold">{text.units[unit]}</span>
          </span>
        ))}
      </div>
      <p className="px-4 py-2 text-sm font-bold break-words">
        <span className="sr-only">{text.locksSr} </span>
        {line}
      </p>
    </div>
  );
}
