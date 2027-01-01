import Link from "next/link";
import { useId, type ReactNode } from "react";

import type { AthleteName } from "@/application/get-athlete";
import type { PodiumHits } from "@/application/list-my-predictions";
import { Animal } from "@/components/band/animal";
import { Check, Lock, Star } from "@/components/game/icons";
import { LockLine } from "@/components/countdown/lock-line";
import { animalOrHare } from "@/domain/band";
import { TIME_ZONE } from "@/domain/competition";
import { countdown } from "@/domain/countdown";
import type { DisciplineFamily } from "@/domain/discipline";
import { isOpenEvent, type EventSummary } from "@/domain/event";
import type { PodiumGap } from "@/domain/podium-gap";
import { shortAthleteName } from "@/domain/manager-team";
import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

/**
 * What the signed-in player did on this event: the points won with what the podium got right
 * once computed, and the athletes of the podium (null: « autre athlète »); absent for a visitor.
 */
export type MyEventState = {
  predicted: boolean;
  points?: number | null;
  hits?: PodiumHits | null;
  podium?: (AthleteName | null)[];
  /** The athletes of it to replace (#3050); `predicted` is then false. */
  gaps?: PodiumGap[];
};

/**
 * One event of the list (#546, #1614), in the game direction: the hour in Barlow Condensed over
 * the animal of its family (#800), the name and a line under it, one status on the right.
 * An event to play counts down to its lock (« Ferme dans 48 min ») with a red « Jouer »; once
 * posed, my podium on 1-2-3 pills (gold, silver, bronze), « Modifiable jusqu'à … » and a green
 * « Posé »; a finished one is muted, with its winner, my result and my points on a green pill, or
 * « Pas joué » and nothing on the right when I had no podium (#707). A locked one shows a line
 * padlock. « Phare » is a gold pill with a star. A red ring marks an imminent lock.
 * `now` fixes the state for a first render or a story; the lock line itself ticks on the client.
 */
export function EventCard({
  event,
  family,
  mine,
  now = new Date(),
  tick = true,
  whatIsIt,
}: {
  event: EventSummary;
  /** The family of its discipline; unknown or a relay: the hare, the mascot. */
  family?: DisciplineFamily | null;
  mine?: MyEventState;
  now?: Date;
  /** False in stories and screenshots, so the countdown stays on `now`. */
  tick?: boolean;
  /**
   * « C'est quoi ? » (#1352): the button of the sheet of the discipline, under the name. Outside
   * the link (a button cannot sit in a link), placed over the bottom of the card.
   */
  whatIsIt?: ReactNode;
}) {
  const clock = (iso: string) =>
    new Intl.DateTimeFormat("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: TIME_ZONE,
    }).format(new Date(iso));
  const hour = clock(event.startsAt);
  const open = isOpenEvent(event, now);
  const left = countdown(now, event.lockAt);
  const imminent = left.phase === "open" && left.level === "very-soon";
  const predicted = mine?.predicted ?? false;
  const finished = event.status === "finished";
  const gaps = open && mine?.gaps?.length ? mine.gaps : null;
  const points = mine?.points ?? null;
  const id = useId();

  // The right side: my points once computed, the cue while open, nothing for an event not played.
  const notPlayed = finished && mine !== undefined && !predicted;
  let status: React.ReactNode = null;
  if (event.cancellation)
    status = (
      <Pill className="bg-game-inset text-game-ink-soft">{messages.cancellation.label}</Pill>
    );
  else if (notPlayed) status = null;
  else if (finished)
    status =
      points === null ? (
        <Pill className="bg-game-inset text-game-ink-soft">{messages.events.status.finished}</Pill>
      ) : (
        <Pill
          className={
            points > 0
              ? "bg-game-win font-game text-lg font-black text-game-night"
              : "bg-game-inset text-game-ink-soft"
          }
        >
          {messages.points.line(points)}
        </Pill>
      );
  else if (predicted)
    status = (
      <Pill className="bg-game-win text-game-night">
        <Check className="size-3.5" strokeWidth={3} />
        {messages.events.posed}
      </Pill>
    );
  else if (event.status === "live")
    status = <Pill className="bg-game-action text-white">{messages.events.status.live}</Pill>;
  else if (open)
    status = (
      <span className="inline-flex min-h-11 items-center rounded-xl bg-game-action px-3.5 text-sm font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)]">
        {gaps ? messages.events.toComplete : messages.events.play}
      </span>
    );
  else
    status = (
      <Pill className="bg-game-inset text-game-ink-soft">
        <Lock className="size-3.5" />
        {messages.countdown.locked}
      </Pill>
    );

  // Under the name: the winner and my result once finished, else my podium or the time left.
  const hits = mine?.hits;
  const podium = mine?.podium;
  let line: React.ReactNode = null;
  if (event.cancellation) line = messages.cancellation.why(event.cancellation);
  else if (finished) {
    if (notPlayed) line = messages.events.notPlayed;
    else if (hits)
      line = hits.perfect
        ? messages.events.perfect
        : messages.playerHome.lastResult.detail(hits.exact, hits.onPodium, event.gender);
  } else if (predicted && podium?.length)
    line = (
      <span className="flex flex-col gap-1.5">
        <span className="flex flex-wrap gap-x-1.5 gap-y-1 text-[13px] text-game-ink">
          {podium.map((a, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <span
                className={cn(
                  "inline-flex size-[18px] items-center justify-center rounded-full font-game text-xs font-black leading-none",
                  MEDALS[i] ?? MEDALS[2],
                )}
              >
                {i + 1}
              </span>
              {a ? shortAthleteName(a.name) : messages.events.otherAthlete}
            </span>
          ))}
        </span>
        {open && <span>{messages.events.editableUntil(clock(event.lockAt))}</span>}
      </span>
    );
  else if (predicted && open) line = messages.events.editable;
  else if (gaps) line = <GapLine>{messages.podiumGap(gaps, event.gender)}</GapLine>;
  else if (open)
    line = <LockLine lockAt={event.lockAt} now={tick ? undefined : now} timeLeft game />;
  const winner = finished ? event.winner : null;

  return (
    <li className={whatIsIt ? "relative" : undefined}>
      <Link
        href={`/epreuves/${event.slug}`}
        className={cn(
          "flex min-h-16 items-center gap-3 rounded-[18px] bg-game-card p-3 text-game-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-game-gold",
          whatIsIt && "pb-14",
          !predicted && !finished && imminent
            ? "shadow-[inset_0_0_0_2px_var(--game-action)]"
            : "shadow-[inset_0_0_0_1px_var(--game-edge)]",
          finished && "opacity-80",
        )}
        // Named by the event, then by the status shown on the right (#517), or « Pas joué ».
        aria-labelledby={`${id}-name ${status ? `${id}-status` : `${id}-line`}`}
      >
        <span id={`${id}-name`} hidden>
          {messages.events.cardLabel(messages.events.name(event.discipline, event.gender), hour)}
        </span>
        <span className="flex w-[52px] shrink-0 flex-col items-center gap-1">
          <span className="font-game text-lg font-extrabold leading-none tabular-nums">{hour}</span>
          <Animal kind={animalOrHare(family)} className="size-9" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span className="break-words text-[17px] font-extrabold leading-tight">
              {messages.events.name(event.discipline, event.gender)}
            </span>
            {event.isFeatured && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-game-gold px-2 py-0.5 text-xs font-extrabold text-game-night">
                <Star className="size-3" />
                {messages.events.featured}
              </span>
            )}
          </p>
          {winner && (
            <p className="break-words text-[13px] text-game-ink-soft">
              {messages.events.winnerLine(winner.name)}
            </p>
          )}
          {line && (
            <div id={`${id}-line`} className="min-w-0 break-words text-[13px] text-game-ink-soft">
              {line}
            </div>
          )}
        </div>
        {status ? (
          <div id={`${id}-status`} className="flex shrink-0 justify-end">
            {status}
          </div>
        ) : (
          <span aria-hidden />
        )}
      </Link>
      {whatIsIt && <div className="absolute bottom-2 left-[76px]">{whatIsIt}</div>}
    </li>
  );
}

/** Who to replace on my podium (#3050), in the ink of the card. */
function GapLine({ children }: { children: ReactNode }) {
  return <span className="font-bold text-game-ink">{children}</span>;
}

/** The medals of the places 1, 2 and 3 on a podium posed. */
const MEDALS = [
  "bg-game-medal-gold text-game-night",
  "bg-game-medal-silver text-game-night",
  "bg-game-medal-bronze text-white",
];

/** A status pill on the right of a card (#1614). */
function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-extrabold",
        className,
      )}
    >
      {children}
    </span>
  );
}
