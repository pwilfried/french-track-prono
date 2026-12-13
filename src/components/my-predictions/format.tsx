import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { MyFinal, MyPick } from "@/application/my-predictions";
import { Animal } from "@/components/band/animal";
import { animalOrHare } from "@/domain/band";
import { competitionDay, TIME_ZONE } from "@/domain/competition";
import { cn } from "@/lib/utils";

const text = messages.myPredictions;

export const hourOf = new Intl.DateTimeFormat("fr-FR", {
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

export const eventName = (f: MyFinal) => messages.events.name(f.discipline, f.gender);
export const eventHref = (f: MyFinal) => `/epreuves/${f.eventSlug}`;
/** « ven. 25 juin 20:35 ». */
export const dayAndHour = (instant: string) =>
  `${dayOf.format(new Date(instant))} ${hourOf.format(new Date(instant))}`;
// Noon UTC is the same date in Paris.
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
/** A competition day (YYYY-MM-DD) as « mar. 15 déc. ». */
export const dayName = (day: string) => dayOf.format(noon(day));

/** « Ce soir », « Hier soir », « Demain », else the day: the competition day against today's. */
export function eveningName(day: string, now: Date): string {
  const days = Math.round(
    (Date.parse(day) - Date.parse(competitionDay(now.toISOString()))) / 86_400_000,
  );
  if (days === 0) return text.tonight;
  if (days === -1) return text.lastNight;
  if (days === 1) return text.tomorrow;
  return dayName(day);
}

/** The animal of a final's family (#1445), decorative: the event's name sits next to it. */
export function FinalAnimal({ final, className }: { final: MyFinal; className: string }) {
  return <Animal kind={animalOrHare(final.family)} className={className} />;
}

/** Numbers of the game direction: Barlow Condensed, tabular. */
export const gameNumber = "font-game tabular-nums";

/** The empty state of a chip, with the next action when there is one. */
export function Empty({ children, action }: { children: string; action?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-[14px] bg-game-card p-4 text-sm text-game-ink-soft">{children}</p>
      {action && (
        <Link
          href="/competitions"
          className="flex min-h-11 items-center justify-center rounded-xl border border-game-edge-strong px-4 text-sm font-bold text-game-ink"
        >
          {text.toDo.seeEvents}
        </Link>
      )}
    </div>
  );
}

/** A small status tag at the end of a line: gold to do, green placed, red when it locks soon. */
export function StatusTag({
  tone,
  children,
}: {
  tone: "todo" | "placed" | "urgent";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-bold whitespace-nowrap",
        tone === "todo" && "bg-game-gold text-game-night",
        tone === "placed" && "bg-game-win text-game-night",
        tone === "urgent" && "bg-game-action text-white",
      )}
    >
      {children}
    </span>
  );
}

/** A stroke check mark, for « Posé » and the right places. */
export function CheckMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={cn("size-3.5", className)}>
      <path
        d="M3 8.5l3 3 7-7"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** How a pick turned out, drawn: a check, two arrows (on the podium, wrong step), a cross. */
export function HitMark({ hit }: { hit: MyPick["hit"] }) {
  if (hit === "pending") return null;
  return (
    <span className="mr-1 inline-flex align-[-2px]">
      {hit === "exact" ? (
        <CheckMark className="text-game-win-text" />
      ) : (
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={cn(
            "size-3.5",
            hit === "misplaced" ? "text-game-gold-text" : "text-game-alert-text",
          )}
        >
          <path
            d={hit === "misplaced" ? "M3 6h9l-2.5-2.5M13 10H4l2.5 2.5" : "M4 4l8 8M12 4l-8 8"}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      <span className="sr-only">{text.scored.hitLabel[hit]}</span>
    </span>
  );
}
