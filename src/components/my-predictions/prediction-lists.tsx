import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type {
  MyFinal,
  MyPick,
  MyPlacedPrediction,
  MyScoredPrediction,
} from "@/application/my-predictions";
import { CountdownBadge } from "@/components/countdown/countdown-badge";
import { buttonVariants } from "@/components/ui/button";
import { competitionDay, TIME_ZONE } from "@/domain/competition";
import { eventPhase, lockLabel } from "@/domain/countdown";
import type { ScoreHeadline } from "@/domain/prediction-history";
import { cn } from "@/lib/utils";

const text = messages.myPredictions;
const medals = ["🥇", "🥈", "🥉"];

const hourOf = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const dayOf = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});

const eventName = (f: MyFinal) => messages.events.name(f.discipline, f.gender);
const eventHref = (f: MyFinal) => `/epreuves/${f.eventSlug}`;
/** « ven. 25 juin 20:35 ». */
const dayAndHour = (instant: string) =>
  `${dayOf.format(new Date(instant))} ${hourOf.format(new Date(instant))}`;

/** « Ce soir », « Hier soir », « Demain », else the day: the competition day against today's. */
export function eveningName(day: string, now: Date): string {
  const days = Math.round(
    (Date.parse(day) - Date.parse(competitionDay(now.toISOString()))) / 86_400_000,
  );
  if (days === 0) return text.tonight;
  if (days === -1) return text.lastNight;
  if (days === 1) return text.tomorrow;
  // Noon UTC is the same date in Paris.
  return dayOf.format(new Date(`${day}T12:00:00Z`));
}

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
    <h3
      id={id}
      className="flex items-baseline justify-between gap-3 text-xs font-bold uppercase tracking-wide text-gold-ink dark:text-secondary"
    >
      <span className="min-w-0 break-words">
        {text.evening(eveningName(day, now), competitionOf(lines))}
      </span>
      {total !== undefined && (
        <span className="shrink-0 font-mono text-sm tabular-nums text-success-text">
          {messages.points.line(total)}
        </span>
      )}
    </h3>
  );
}

function Empty({ children, action }: { children: string; action?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">{children}</p>
      {action && (
        <Link href="/competitions" className={buttonVariants({ variant: "outline" })}>
          {text.toDo.seeEvents}
        </Link>
      )}
    </div>
  );
}

/**
 * « À faire » (#1347): the open finals without my podium, the first to lock first. Those locking
 * within a day in a card with the time left (the countdown of the design system, ticking unless
 * `tick` is false) and « Pronostiquer »; the later ones in a compact card.
 */
export function ToDoList({
  finals,
  now,
  tick = true,
}: {
  finals: MyFinal[];
  now: Date;
  /** False in stories and screenshots, so the countdown stays on `now`. */
  tick?: boolean;
}) {
  if (finals.length === 0) return <Empty>{text.toDo.empty}</Empty>;
  const soon = finals.filter((f) => lockLabel(now, f.lockAt).kind === "in");
  const later = finals.filter((f) => lockLabel(now, f.lockAt).kind === "on");
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{text.toDo.intro}</p>
      {soon.length > 0 && (
        <ul className="flex flex-col gap-2">
          {soon.map((f) => (
            <li
              key={f.eventId}
              className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words font-extrabold">{eventName(f)}</span>
                <span className="shrink-0 font-mono tabular-nums">
                  <CountdownBadge lockAt={f.lockAt} now={tick ? undefined : now} compact />
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {`${f.competitionName} · ${dayAndHour(f.startsAt)}`}
              </span>
              <Link href={eventHref(f)} className={cn(buttonVariants(), "w-full")}>
                {text.toDo.predict}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {later.length > 0 && (
        <section aria-labelledby="to-do-later" className="flex flex-col gap-2">
          <h3
            id="to-do-later"
            className="text-xs font-bold uppercase tracking-wide text-muted-foreground"
          >
            {text.toDo.laterTitle}
          </h3>
          <ul className="flex flex-col gap-2">
            {later.map((f) => (
              <li key={f.eventId}>
                <Link
                  href={eventHref(f)}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-card border border-border bg-card px-3.5 py-2 text-sm"
                >
                  <span className="min-w-0 break-words font-semibold">{eventName(f)}</span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {dayAndHour(f.startsAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PickName({ pick }: { pick: MyPick }) {
  return <span className="min-w-0 flex-1 break-words">{pick.name ?? text.other}</span>;
}

/**
 * « Posés » (#1347): my podiums not scored yet, by evening. Each card: the event, the jokers
 * played, the three athletes, until when it can change with « Modifier », or that it is locked.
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
    <div className="flex flex-col gap-4">
      {evenings.map((evening, i) => {
        const id = `placed-${i}`;
        return (
          <section key={id} aria-labelledby={id} className="flex flex-col gap-2">
            <EveningHeading id={id} day={evening.day} lines={evening.lines} now={now} />
            <ul className="flex flex-col gap-2">
              {evening.lines.map((line) => {
                const open = eventPhase(now, line.lockAt) === "open";
                return (
                  <li
                    key={line.eventId}
                    className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
                  >
                    <span className="break-words font-extrabold">{eventName(line)}</span>
                    {line.jokers.length > 0 && (
                      <span className="flex flex-wrap gap-1.5">
                        {line.jokers.map((joker) => (
                          <span
                            key={joker}
                            className="rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-bold text-gold-ink"
                          >
                            {text.placed.joker(
                              messages.leagueJokers.emoji[joker],
                              messages.leagueJokers.name[joker],
                            )}
                          </span>
                        ))}
                      </span>
                    )}
                    <ol className="flex flex-col gap-1 text-sm">
                      {line.picks.map((pick, slot) => (
                        <li key={slot} className="flex items-center gap-2">
                          <span aria-hidden="true">{medals[slot]}</span>
                          <PickName pick={pick} />
                        </li>
                      ))}
                    </ol>
                    <span className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>
                        {open
                          ? text.placed.editableUntil(hourOf.format(new Date(line.lockAt)))
                          : text.placed.locked}
                      </span>
                      {open && (
                        <Link
                          href={eventHref(line)}
                          className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-accent-text underline-offset-4 hover:underline"
                        >
                          {text.placed.edit}
                        </Link>
                      )}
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
 * « Corrigés » (#1347): my scored podiums by evening with the total of each, the latest first.
 * Each card: the event and its points, my three athletes with ✅ (right place), 🔄 (on the podium,
 * real place in grey) or ❌ (off it, real place when known), why, and the jokers played.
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
    <div className="flex flex-col gap-4">
      {evenings.map((evening, i) => {
        const id = `scored-${i}`;
        return (
          <section key={id} aria-labelledby={id} className="flex flex-col gap-2">
            <EveningHeading
              id={id}
              day={evening.day}
              lines={evening.lines}
              now={now}
              total={evening.total}
            />
            <ul className="flex flex-col gap-2">
              {evening.lines.map((line) => (
                <li key={line.eventId}>
                  <Link
                    href={eventHref(line)}
                    className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 break-words font-extrabold">{eventName(line)}</span>
                      <span
                        className={cn(
                          "shrink-0 font-mono text-lg font-extrabold tabular-nums",
                          line.points > 0 ? "text-success-text" : "text-muted-foreground",
                        )}
                      >
                        {messages.points.line(line.points)}
                      </span>
                    </span>
                    <ol className="flex flex-col gap-1 text-sm">
                      {line.picks.map((pick, slot) => (
                        <li key={slot} className="flex items-center gap-2">
                          <span aria-hidden="true">{medals[slot]}</span>
                          <PickName pick={pick} />
                          {pick.hit !== "pending" && (
                            <span className="flex shrink-0 items-center gap-1">
                              {pick.hit !== "exact" && pick.place !== null && (
                                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                                  {text.scored.place(pick.place)}
                                </span>
                              )}
                              <span aria-hidden="true">{text.scored.hit[pick.hit]}</span>
                              <span className="sr-only">{text.scored.hitLabel[pick.hit]}</span>
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                    <span className="text-sm font-semibold">{headlineText(line.headline)}</span>
                    {line.jokers.map(({ joker, points }) => (
                      <span
                        key={joker}
                        className="text-xs font-bold text-gold-ink dark:text-secondary"
                      >
                        {text.scored.joker(
                          messages.leagueJokers.emoji[joker],
                          messages.leagueJokers.name[joker],
                          points,
                        )}
                      </span>
                    ))}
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
