import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { animalOrHare } from "@/domain/band";
import { TIME_ZONE, utcToParis } from "@/domain/competition";
import { countdown, splitDuration } from "@/domain/countdown";
import type { DisciplineFamily } from "@/domain/discipline";
import { cn } from "@/lib/utils";

const text = messages.predictCard;

const time = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const shortDay = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});

/** « 19:40 » today, else « sam. 13 sept. 19:40 » (Paris time). */
function whenOf(startsAt: string, now: Date): string {
  const at = new Date(startsAt);
  const sameDay = utcToParis(startsAt).slice(0, 10) === utcToParis(now.toISOString()).slice(0, 10);
  return sameDay ? time.format(at) : `${shortDay.format(at)} ${time.format(at)}`;
}

/** The gold, silver and bronze of the three places (docs/DESIGN.md, game direction). */
export const MEDAL = [
  "bg-game-medal-gold text-game-night",
  "bg-game-medal-silver text-game-night",
  "bg-game-medal-bronze text-game-night",
] as const;

/** A place in a round medal: 1, 2, 3 in gold, silver, bronze. */
export function MedalDot({ place, className }: { place: 1 | 2 | 3; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full font-game text-sm font-extrabold tabular-nums",
        MEDAL[place - 1],
        className,
      )}
    >
      {place}
    </span>
  );
}

/**
 * « ferme dans 45 min » (#1447): the time left before the lock of the event, the same lock the
 * database checks (`now() >= lock_at`). Null once it is locked.
 */
export function CountdownChip({ now, lockAt }: { now: Date; lockAt: string }) {
  const left = countdown(now, lockAt);
  if (left.phase === "locked") return null;
  const duration = messages.countdown.duration(splitDuration(left.remainingSeconds));
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap",
        left.level === "very-soon"
          ? "bg-game-alert-text/15 text-game-alert-text"
          : "bg-game-gold/15 text-game-gold-text",
      )}
    >
      <HourglassIcon />
      <span aria-hidden>{text.closesIn(duration)}</span>
      <span className="sr-only">{text.closesInLabel(duration)}</span>
    </span>
  );
}

export type PredictCardProps = {
  /** « 200 m femmes ». */
  name: string;
  /** The family of its discipline: the card wears its animal of Ma bande. */
  family: DisciplineFamily | null;
  /** « Lisbonne ». */
  competition: string;
  /** ISO 8601. */
  startsAt: string;
  /** ISO 8601: predictions close then. */
  lockAt: string;
  now: Date;
  /** The prediction page, opened from where the card is (a league: `?ligue=`). */
  href: string;
  /** My podium, 1st to 3rd (null: « autre athlète »); null while I have none. */
  podium: (string | null)[] | null;
  /** Where my podium counts, seen from a league: the other leagues and the joker played here. */
  leagues?: { others: number; joker: string | null };
};

/**
 * A final to predict (#1447, shared with « Mes pronos » #1445): its animal, name, competition,
 * hour of the final and the gold countdown. Without a podium: three dotted places and the red
 * « Faire mon podium »; with one: the three athletes in their medals, where it counts, « Modifier ».
 */
export function PredictCard({
  name,
  family,
  competition,
  startsAt,
  lockAt,
  now,
  href,
  podium,
  leagues,
}: PredictCardProps) {
  return (
    <article
      aria-label={name}
      className="flex flex-col gap-3 rounded-2xl bg-game-card p-4 text-game-ink shadow-[0_2px_8px_rgb(0_0_0/0.25)]"
    >
      <div className="flex items-start gap-3">
        <Animal kind={animalOrHare(family)} className="size-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-extrabold break-words">{name}</h3>
          <p className="text-sm text-game-ink-soft">
            {text.final(competition, whenOf(startsAt, now))}
          </p>
        </div>
        <CountdownChip now={now} lockAt={lockAt} />
      </div>
      {podium ? (
        <>
          <ol aria-label={text.podiumLabel} className="grid grid-cols-3 gap-2">
            {podium.slice(0, 3).map((athlete, i) => (
              <li
                key={i}
                className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-xl bg-game-tile px-2 py-1.5 text-sm font-bold"
              >
                <MedalDot place={(i + 1) as 1 | 2 | 3} />
                <span className="sr-only">{text.slot(i + 1)} : </span>
                <span className="min-w-0 break-words">{athlete ?? text.other}</span>
              </li>
            ))}
          </ol>
          {leagues && (
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              <span className="rounded-lg bg-game-win/20 px-2 py-1 text-game-ink">
                {text.countsHere}
              </span>
              <span className="rounded-lg bg-game-tile px-2 py-1 text-game-ink-soft">
                {text.otherLeagues(leagues.others, leagues.joker)}
              </span>
            </div>
          )}
          <Link
            href={href}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-game-ink-muted px-4 font-bold text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
          >
            {text.modify}
          </Link>
        </>
      ) : (
        <>
          <ol aria-label={text.slotsLabel} className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((place) => (
              <li
                key={place}
                className="flex min-h-11 items-center justify-center rounded-xl border-2 border-dashed border-game-ink-muted/60 font-game text-lg font-extrabold text-game-ink-muted"
              >
                <span aria-hidden>{place}</span>
                <span className="sr-only">{text.slot(place)}</span>
              </li>
            ))}
          </ol>
          <Link
            href={href}
            className="inline-flex min-h-14 w-full items-center justify-center rounded-xl bg-game-action px-4 text-lg font-extrabold text-white shadow-[0_4px_0_var(--game-action-shadow)] focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-0.5 active:shadow-[0_2px_0_var(--game-action-shadow)] motion-reduce:active:translate-y-0"
          >
            {text.makePodium}
          </Link>
        </>
      )}
    </article>
  );
}

function HourglassIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9" />
    </svg>
  );
}
