import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { ProgramDay } from "@/domain/program";
import { cn } from "@/lib/utils";

const text = messages.competitions.days;
const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" });
const fullDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/**
 * The days of the competition as scrolling tabs (#659): the weekday (« auj. » for today) over the
 * date, a dot on a finished day and on today. Plain links (`?jour=`), so the page stays a server
 * component and a day can be shared.
 */
export function DayBar({
  days,
  selected,
  hrefOf,
}: {
  days: ProgramDay[];
  selected: string | null;
  hrefOf: (day: string) => string;
}) {
  if (days.length === 0) return null;
  return (
    <nav aria-label={text.label} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(56px, 1fr))` }}
      >
        {days.map((d) => {
          const active = d.day === selected;
          const state = [d.today && text.todayLabel, d.done && text.doneLabel].filter(Boolean);
          return (
            <li key={d.day}>
              <Link
                href={hrefOf(d.day)}
                aria-current={active ? "date" : undefined}
                aria-label={[fullDay(d.day), ...state].join(", ")}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-[14px] leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold",
                  active
                    ? "bg-game-gold text-game-night"
                    : "bg-game-card text-game-ink-soft shadow-[inset_0_0_0_1px_var(--game-edge)]",
                )}
              >
                <span className={cn("text-xs", active && "font-bold")}>
                  {d.today ? text.today : weekday(d.day).replace(".", "") + "."}
                </span>
                <span
                  className={cn(
                    "font-game text-[22px] font-black tabular-nums",
                    !active && "text-game-ink",
                  )}
                >
                  {Number(d.day.slice(8, 10))}
                </span>
                {/* « fini » in green, a red dot for today, else a blank line so the tiles align. */}
                {d.today ? (
                  <span aria-hidden="true" className="mt-1 size-1.5 rounded-full bg-game-action" />
                ) : d.done ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 text-[11px] font-bold",
                      active ? "text-game-night" : "text-game-win-text",
                    )}
                  >
                    {text.done}
                  </span>
                ) : (
                  <span aria-hidden="true" className="mt-0.5 text-[11px]">
                    &nbsp;
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The days bar while the page loads. */
export function DayBarSkeleton({ days = 4 }: { days?: number }) {
  return (
    <div className="flex gap-1.5" aria-hidden="true">
      {Array.from({ length: days }, (_, i) => (
        <span
          key={i}
          className="size-14 animate-pulse rounded-[14px] bg-game-card motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
