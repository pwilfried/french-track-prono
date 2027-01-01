import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type {
  EveningFinal,
  LaterCompetition,
  MyEvening,
  MyFinal,
  MyToPlay,
  PlayScope,
} from "@/application/my-predictions";
import { lockLabel, splitDuration } from "@/domain/countdown";
import { eveningHour } from "@/components/evening-hour";
import { cn } from "@/lib/utils";

import {
  CheckMark,
  dayAndHour,
  daysName,
  Empty,
  eveningName,
  eventHref,
  eventName,
  FinalAnimal,
  gameNumber,
  StatusTag,
} from "./format";
import { eveningChainHref, myPredictionsHref } from "./href";

const text = messages.myPredictions;

/** « Plus tard » shows this many competitions, then one card for the others. */
export const LATER_SHOWN = 2;

/** The home shows this many podiums to complete, then a link to « Mes pronos ». */
const GAPS_SHOWN = 2;

const durationUntil = (now: Date, instant: string) =>
  messages.countdown.duration(
    splitDuration(Math.max(0, Math.ceil((Date.parse(instant) - now.getTime()) / 1000))),
  );

/**
 * « À jouer » (#1445): the next evening in a card (its progress ring, « Faire mes n podiums »
 * chaining its finals, one line per final), then « Plus tard » folded by competition, then the link to every open
 * final. `all` unfolds every competition of « Plus tard ».
 */
export function ToPlayList({
  view,
  now,
  all = false,
}: {
  view: MyToPlay;
  now: Date;
  all?: boolean;
}) {
  if (!view.evening) {
    return (
      <Empty action>
        {view.waiting > 0 ? text.toDo.emptyWaiting(view.waiting) : text.toDo.empty}
      </Empty>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {/* Those of tonight say it on their line; the others are folded in « Plus tard ». */}
      <PodiumGaps finals={view.later.flatMap((c) => c.finals).filter((f) => f.gaps)} all />
      <EveningCard evening={view.evening} now={now} scope={view} />
      {view.free && <PlayWithFriends />}
      {view.later.length > 0 && <Later competitions={view.later} all={all} />}
      {!view.free && <OutsideLeagues outside={view.outside} />}
      <AllOpen />
    </div>
  );
}

/** « Joue aussi contre tes potes » (#1842): a player without a league can start or join one. */
function PlayWithFriends() {
  return (
    <section
      aria-labelledby="play-with-friends"
      className="flex flex-col gap-2 rounded-[18px] bg-game-card p-4 ring-1 ring-game-edge"
    >
      <h2 id="play-with-friends" className="font-game text-xl leading-tight font-black uppercase">
        {text.toDo.friendsTitle}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <Link
          href="/ligues/creer"
          className="flex min-h-11 items-center justify-center rounded-xl bg-game-action px-3 text-center text-sm font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)] active:translate-y-px"
        >
          {text.toDo.createLeague}
        </Link>
        <Link
          href="/ligues?onglet=decouvrir"
          className="flex min-h-11 items-center justify-center rounded-xl px-3 text-center text-sm font-bold ring-1 ring-game-edge-strong ring-inset"
        >
          {text.toDo.publicLeague}
        </Link>
      </div>
    </section>
  );
}

/** The quiet line for the open finals outside the player's leagues (#1842), with its link. */
export function OutsideLeagues({ outside }: { outside: number }) {
  if (outside <= 0) return null;
  return (
    <Link
      href="/competitions"
      className="flex min-h-11 items-center rounded-[14px] px-4 py-2 text-sm text-game-ink-soft ring-1 ring-game-edge-strong ring-dashed ring-inset"
    >
      {text.toDo.outside(outside)}
    </Link>
  );
}

/** What is to do on a final, for a screen reader: a podium to do, or one an athlete left (#3050). */
const statusLabel = (final: EveningFinal) =>
  final.placed
    ? text.toDo.placedLabel
    : final.gaps
      ? text.toDo.toCompleteLabel
      : text.toDo.toDoLabel;

/** Who to replace on a podium to complete (#3050); nothing on any other final. */
function GapText({ final }: { final: MyFinal }) {
  if (!final.gaps) return null;
  return (
    <span className="text-xs font-bold break-words text-game-gold-text">
      {messages.podiumGap(final.gaps, final.gender)}
    </span>
  );
}

/**
 * The podiums to complete (#3050), over the rest: each says who left and opens its final. The home
 * shows the first ones, « Mes pronos » shows them `all`.
 */
export function PodiumGaps({ finals, all = false }: { finals: MyFinal[]; all?: boolean }) {
  if (finals.length === 0) return null;
  const shown = all ? finals : finals.slice(0, GAPS_SHOWN);
  return (
    <section
      aria-label={text.toDo.gapsLabel}
      className="flex flex-col gap-1 rounded-[18px] bg-game-gold p-2 text-game-night"
    >
      {shown.map((f) => (
        <Link
          key={f.eventId}
          href={eventHref(f)}
          className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5"
        >
          <span className="flex min-w-0 flex-1 flex-col text-sm">
            <span className="font-extrabold break-words">{text.toDo.gapTitle(eventName(f))}</span>
            <span className="break-words">{messages.podiumGap(f.gaps ?? [], f.gender)}</span>
          </span>
          <span aria-hidden="true">→</span>
        </Link>
      ))}
      {finals.length > shown.length && (
        <Link
          href={myPredictionsHref("todo", { all: true })}
          className="flex min-h-11 items-center px-2 text-sm font-bold underline underline-offset-4"
        >
          {text.toDo.gapsMore(finals.length - shown.length)}
        </Link>
      )}
    </section>
  );
}

/** Under « À faire » (#1738): the other open finals stay one tap away, in « Compétitions ». */
function AllOpen() {
  return (
    <div className="flex flex-col gap-1">
      <Link
        href="/competitions"
        className="flex min-h-11 items-center justify-between gap-3 rounded-[14px] px-4 py-2.5 font-semibold ring-1 ring-game-edge-strong ring-inset"
      >
        {text.toDo.allOpen}
        <span aria-hidden="true">→</span>
      </Link>
      <p className="px-1 text-sm text-game-ink-soft">{text.toDo.allOpenHint}</p>
    </div>
  );
}

/** The progress ring of the evening: placed over all, in gold on a faint track. */
function Ring({ placed, total }: { placed: number; total: number }) {
  const r = 29;
  const length = 2 * Math.PI * r;
  const done = total === 0 ? 0 : placed / total;
  return (
    <div
      role="img"
      aria-label={text.toDo.progress(placed, total)}
      className="relative grid size-[66px] shrink-0 place-items-center"
    >
      <svg viewBox="0 0 66 66" aria-hidden="true" className="absolute inset-0 -rotate-90">
        <circle
          cx={33}
          cy={33}
          r={r}
          fill="none"
          stroke="var(--game-edge-strong)"
          strokeWidth={6}
        />
        {done > 0 && (
          <circle
            cx={33}
            cy={33}
            r={r}
            fill="none"
            stroke="var(--game-gold)"
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${length * done} ${length}`}
            className="transition-[stroke-dasharray] duration-500 motion-reduce:transition-none"
          />
        )}
      </svg>
      <span aria-hidden="true" className={cn(gameNumber, "text-xl font-extrabold")}>
        {placed}/{total}
      </span>
    </div>
  );
}

/**
 * The evening card. `compact` is the home's (#1495): the finals of the evening as a row of band
 * animals (44 px, ticked and dimmed once placed, each opening its final) instead of one line each.
 */
export function EveningCard({
  evening,
  now,
  scope,
  compact = false,
}: {
  evening: MyEvening;
  now: Date;
  scope: PlayScope;
  compact?: boolean;
}) {
  const toDo = evening.finals.filter((f) => !f.placed);
  const placed = evening.finals.length - toDo.length;
  const free = scope.free;
  // Nothing to do now, but finals still closed: not « Tout est posé » (#3145).
  const waiting = toDo.length === 0 ? scope.waiting : 0;
  return (
    <section
      aria-label={text.toDo.eveningLabel}
      className="flex flex-col gap-4 rounded-[22px] bg-gradient-to-b from-game-card to-game-inset p-4 ring-1 ring-game-edge"
    >
      <div className="flex items-center gap-3.5">
        {!free && <Ring placed={placed} total={evening.finals.length} />}
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs font-bold tracking-wide break-words text-game-gold-text uppercase">
            {text.toDo.kicker(eveningName(evening.finals, now), evening.competitionName)}
          </span>
          <h2 className="font-game text-[26px] leading-tight font-black uppercase">
            {toDo.length === 0
              ? waiting > 0
                ? text.toDo.placedSoFar
                : text.toDo.allPlaced
              : free
                ? text.toDo.freeLeft(toDo.length)
                : text.toDo.left(toDo.length)}
          </h2>
          <span className="text-sm text-game-ink-soft">
            {text.toDo.firstLock(durationUntil(now, evening.firstLockAt))}
          </span>
          {free ? (
            placed > 0 && (
              <span className="text-sm font-semibold">{text.toDo.freePlaced(placed)}</span>
            )
          ) : (
            <span className="text-sm break-words text-game-ink-soft">
              {text.toDo.forLeagues(scope.leagueNames)}
            </span>
          )}
        </div>
      </div>
      {waiting > 0 && <p className="text-sm text-game-ink-soft">{text.toDo.waiting(waiting)}</p>}
      {free && <p className="text-sm text-game-ink-soft">{text.toDo.freeHint}</p>}
      {toDo.length > 0 && (
        <Link
          href={eveningChainHref(toDo.map((f) => f.eventSlug))}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-game-action px-4 text-base font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)] active:translate-y-px"
        >
          {free ? text.toDo.freeStart : text.toDo.start(toDo.length)}
          <span aria-hidden="true">→</span>
        </Link>
      )}
      {compact ? (
        <ul className="flex flex-wrap gap-2">
          {evening.finals.map((f) => (
            <EveningAnimal key={f.eventId} final={f} />
          ))}
        </ul>
      ) : (
        <ul className="-mx-1 flex flex-col">
          {evening.finals.map((f, i) => (
            <EveningLine key={f.eventId} final={f} now={now} first={i === 0} />
          ))}
        </ul>
      )}
    </section>
  );
}

function EveningAnimal({ final }: { final: EveningFinal }) {
  return (
    <li>
      <Link
        href={eventHref(final)}
        aria-label={`${eventName(final)}, ${statusLabel(final)}`}
        className={cn(
          "relative grid size-11 place-items-center rounded-full bg-game-tile",
          final.placed && "opacity-50",
        )}
      >
        <FinalAnimal final={final} className="size-10" />
        {final.placed && (
          <span className="absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full bg-game-win text-game-night">
            <CheckMark />
          </span>
        )}
      </Link>
    </li>
  );
}

function EveningLine({ final, now, first }: { final: EveningFinal; now: Date; first: boolean }) {
  const lock = lockLabel(now, final.lockAt, { timeLeft: true });
  const urgent = lock.kind === "in" && lock.urgent;
  return (
    <li className={cn(!first && "border-t border-game-edge")}>
      <Link
        href={eventHref(final)}
        aria-label={`${eventName(final)}, ${statusLabel(final)}`}
        className="flex min-h-[52px] items-center gap-3 rounded-lg px-1 py-1.5"
      >
        <FinalAnimal final={final} className="size-10" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold break-words">{eventName(final)}</span>
          <span className="text-xs text-game-ink-soft">
            {text.toDo.finalAt(eveningHour(final.startsAt), durationUntil(now, final.lockAt))}
          </span>
          <GapText final={final} />
        </span>
        {final.placed ? (
          <StatusTag tone="placed">
            {text.toDo.placed}
            <CheckMark />
          </StatusTag>
        ) : (
          <StatusTag tone={urgent ? "urgent" : "todo"}>
            {final.gaps ? text.toDo.toComplete : text.toDo.toDo}
          </StatusTag>
        )}
      </Link>
    </li>
  );
}

function Later({ competitions, all }: { competitions: LaterCompetition[]; all: boolean }) {
  const shown = all ? competitions : competitions.slice(0, LATER_SHOWN);
  const others = competitions.slice(shown.length);
  return (
    <section aria-labelledby="to-play-later" className="flex flex-col gap-2">
      <h2
        id="to-play-later"
        className="text-xs font-bold tracking-wide text-game-ink-muted uppercase"
      >
        {text.toDo.laterTitle}
      </h2>
      {shown.map((c) => (
        <details
          key={c.competitionSlug}
          className="group rounded-[14px] bg-game-card ring-1 ring-game-edge"
        >
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold break-words">{c.competitionName}</span>
              <span className="text-xs text-game-ink-soft">{daysName(c.firstDay, c.lastDay)}</span>
            </span>
            <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-game-gold px-2.5 text-xs font-bold text-game-night">
              {text.toDo.finals(c.finals.length)}
            </span>
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="size-4 shrink-0 text-game-ink-soft transition-transform group-open:rotate-180 motion-reduce:transition-none"
            >
              <path
                d="M4 6l4 4 4-4"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </summary>
          <ul className="flex flex-col px-2 pb-2">
            {c.finals.map((f) => (
              <li key={f.eventId} className="border-t border-game-edge">
                <Link
                  href={eventHref(f)}
                  className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-1 text-sm"
                >
                  <FinalAnimal final={f} className="size-7" />
                  <span className="min-w-0 flex-1 font-semibold break-words">{eventName(f)}</span>
                  <span className={cn(gameNumber, "shrink-0 text-sm text-game-ink-soft")}>
                    {dayAndHour(f.startsAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {others.length > 0 && (
        <Link
          href={myPredictionsHref("todo", { all: true })}
          className="flex min-h-14 items-center justify-between gap-3 rounded-[14px] bg-game-card px-4 py-2.5 font-semibold ring-1 ring-game-edge"
        >
          {text.toDo.others(
            others.length,
            others.reduce((n, c) => n + c.finals.length, 0),
          )}
          <span aria-hidden="true">→</span>
        </Link>
      )}
    </section>
  );
}
