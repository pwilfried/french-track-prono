import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type {
  MyFinal,
  MyPick,
  MyPlacedPrediction,
  MyScoredPrediction,
} from "@/application/my-predictions";
import { eventPhase } from "@/domain/countdown";
import type { ScoreHeadline } from "@/domain/prediction-history";
import { GOLD_POINTS } from "@/components/game/gold-points";
import { cn } from "@/lib/utils";

import {
  Empty,
  eveningName,
  eventHref,
  eventName,
  FinalAnimal,
  gameNumber,
  HitMark,
  hourOf,
} from "./format";

const text = messages.myPredictions;
/** The medal of each step of the podium, as a stripe on top (game tokens). */
const medals = ["bg-game-medal-gold", "bg-game-medal-silver", "bg-game-medal-bronze"];

/** The competition of an evening, when all its lines share one. */
const competitionOf = (lines: MyFinal[]) =>
  lines.every((l) => l.competitionSlug === lines[0]?.competitionSlug)
    ? (lines[0]?.competitionName ?? null)
    : null;

function EveningHeading({
  id,
  day,
  lines,
  now,
  total,
}: {
  id: string;
  day: string;
  lines: MyFinal[];
  now: Date;
  total?: number;
}) {
  return (
    <h2
      id={id}
      className="flex items-baseline justify-between gap-3 text-xs font-bold tracking-wide text-game-gold-text uppercase"
    >
      <span className="min-w-0 break-words">
        {text.evening(eveningName(day, now), competitionOf(lines))}
      </span>
      {total !== undefined && (
        <span
          className={cn(gameNumber, GOLD_POINTS, "shrink-0 text-lg font-extrabold normal-case")}
        >
          {messages.points.line(total)}
        </span>
      )}
    </h2>
  );
}

/** One step of my podium: its medal, its place, the athlete's name (two lines at most). */
function PickChip({ pick, slot }: { pick: MyPick; slot: number }) {
  const name = pick.name ?? text.other;
  return (
    <li className="flex min-w-0 flex-col items-center gap-0.5 overflow-hidden rounded-md bg-game-tile pb-1.5 text-center">
      <span aria-hidden="true" className={cn("h-1 w-full shrink-0", medals[slot])} />
      <span aria-hidden="true" className={cn(gameNumber, "text-lg leading-tight font-extrabold")}>
        {slot + 1}
      </span>
      <span
        aria-hidden="true"
        className="line-clamp-2 max-w-full px-1.5 text-xs font-semibold break-words"
      >
        {name}
      </span>
      <span className="sr-only">{text.placed.pick(slot + 1, name)}</span>
    </li>
  );
}

/**
 * « Posés » (#1347, #1445): my podiums not scored yet, by evening. A compact card each: the
 * animal and the event with « Modifier » while open, the three steps of the podium, the joker
 * played and until when it can change.
 */
export function PlacedList({
  evenings,
  now,
}: {
  evenings: { day: string; lines: MyPlacedPrediction[] }[];
  now: Date;
}) {
  if (evenings.length === 0) return <Empty action>{text.placed.empty}</Empty>;
  return (
    <div className="flex flex-col gap-5">
      {evenings.map((evening, i) => {
        const id = `placed-${i}`;
        return (
          <section key={id} aria-labelledby={id} className="flex flex-col gap-2">
            <EveningHeading id={id} day={evening.day} lines={evening.lines} now={now} />
            <ul className="flex flex-col gap-2">
              {evening.lines.map((line) => {
                const open = eventPhase(now, line.lockAt) === "open";
                const hour = hourOf.format(new Date(line.lockAt));
                const joker = line.jokers.map((j) => messages.leagueJokers.name[j]).join(", ");
                return (
                  <li
                    key={line.eventId}
                    className="flex flex-col gap-2 rounded-[14px] bg-game-card px-3.5 py-2.5 ring-1 ring-game-edge"
                  >
                    <span className="flex items-center gap-2.5">
                      <FinalAnimal final={line} className="size-8" />
                      <span className="min-w-0 flex-1 font-bold break-words">
                        {eventName(line)}
                      </span>
                      {open && (
                        <Link
                          href={eventHref(line)}
                          className="inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-game-ink-soft underline-offset-4 hover:underline"
                        >
                          {text.placed.edit}
                        </Link>
                      )}
                    </span>
                    <ol className="grid grid-cols-3 gap-1.5">
                      {line.picks.map((pick, slot) => (
                        <PickChip key={slot} pick={pick} slot={slot} />
                      ))}
                    </ol>
                    <span className="text-xs text-game-ink-soft">
                      {joker
                        ? open
                          ? text.placed.jokerUntil(joker, hour)
                          : text.placed.jokerLocked(joker)
                        : open
                          ? text.placed.editableUntil(hour)
                          : text.placed.locked}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function headlineText(headline: ScoreHeadline): string {
  const words = text.scored.headline;
  if (headline.kind === "perfect") return words.perfect;
  if (headline.kind === "podium") return words.podium(headline.onPodium, headline.exact);
  return words.none;
}

/**
 * « Corrigés » (#1347, #1445): my scored podiums by evening (« Compétition · date ») with the
 * total of each, the latest first. One line per event: the animal, the event, how each pick turned
 * out and why, the points in a pill, green when some were won. A cancelled final says « annulée »,
 * why, and the joker given back (#2302).
 */
export function ScoredList({
  evenings,
  now,
}: {
  evenings: { day: string; total: number; lines: MyScoredPrediction[] }[];
  now: Date;
}) {
  if (evenings.length === 0) return <Empty action>{text.scored.empty}</Empty>;
  return (
    <div className="flex flex-col gap-5">
      {evenings.map((evening, i) => {
        const id = `scored-${i}`;
        return (
          <section key={id} aria-labelledby={id} className="flex flex-col gap-2">
            <EveningHeading
              id={id}
              day={evening.day}
              lines={evening.lines}
              now={now}
              // Every final of the evening cancelled: no total (#2302).
              total={evening.lines.every((l) => l.cancellation) ? undefined : evening.total}
            />
            <ul className="flex flex-col overflow-hidden rounded-[14px] bg-game-card ring-1 ring-game-edge">
              {evening.lines.map((line, n) => (
                <li key={line.eventId} className={cn(n > 0 && "border-t border-game-edge")}>
                  <Link
                    href={eventHref(line)}
                    className="flex min-h-16 items-center gap-3 px-3.5 py-2"
                  >
                    <FinalAnimal final={line} className="size-9" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-semibold break-words">{eventName(line)}</span>
                      <span className="text-xs text-game-ink-soft">
                        {line.cancellation ? (
                          messages.cancellation.why(line.cancellation)
                        ) : (
                          <>
                            {line.picks.map((pick, slot) => (
                              <HitMark key={slot} hit={pick.hit} />
                            ))}
                            <span className="ml-1">{headlineText(line.headline)}</span>
                          </>
                        )}
                      </span>
                      {line.jokers.map(({ joker, points }) => (
                        <span key={joker} className="text-xs font-bold text-game-gold-text">
                          {line.cancellation
                            ? messages.cancellation.jokerReturned(messages.leagueJokers.name[joker])
                            : text.scored.joker(messages.leagueJokers.name[joker], points)}
                        </span>
                      ))}
                    </span>
                    {line.cancellation ? (
                      <span className="shrink-0 text-sm font-bold text-game-ink-soft">
                        {messages.cancellation.label}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          gameNumber,
                          "inline-flex h-8 min-w-12 shrink-0 items-center justify-center rounded-full px-2.5 text-base font-extrabold whitespace-nowrap",
                          line.points > 0
                            ? "bg-game-win text-game-night"
                            : "bg-game-tile text-game-ink",
                        )}
                      >
                        {messages.points.line(line.points)}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
