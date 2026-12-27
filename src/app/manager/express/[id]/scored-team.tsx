import type { ExpressScoredPick } from "@/application/manager-express-team";
import { messages } from "@/app/messages.fr";
import { Singlet } from "@/components/game/singlet";
import { TIME_ZONE } from "@/domain/competition";
import { cn } from "@/lib/utils";

const t = messages.managerExpressPlay;
const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/**
 * A team of a locked evening (#2041, boards/2039 view 6): each athlete and what they bring (« +5 »
 * and their place, a withdrawal, « annulée », or the start time while the event is to come). Mine, or the team of
 * a player of my leagues opened from the ranking.
 */
export function ScoredTeam({
  scored,
  label,
  className,
}: {
  scored: ExpressScoredPick[];
  label: string;
  className?: string;
}) {
  return (
    <ul
      aria-label={label}
      className={cn(
        "divide-y divide-game-line overflow-hidden rounded-2xl bg-game-card",
        className,
      )}
    >
      {scored.map(({ event, athlete, points }) => {
        const result = athlete.result;
        return (
          <li key={event.eventId} className="flex items-center gap-3 px-4 py-3">
            <Singlet country={athlete.countryCode} bib={athlete.countryCode} size={44} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-bold">{athlete.name}</span>
              <span className="text-sm text-game-ink-soft">
                {messages.events.name(event.discipline, event.gender)}
              </span>
            </div>
            {event.cancelled ? (
              <span className="shrink-0 text-game-ink-soft">{messages.cancellation.label}</span>
            ) : result ? (
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <span
                  aria-label={t.gainLabel(points)}
                  className={
                    points > 0
                      ? "rounded-full bg-game-win px-2.5 font-game text-xl font-black text-game-night tabular-nums"
                      : "font-game text-xl font-black tabular-nums"
                  }
                >
                  {t.gain(points)}
                </span>
                <span className="text-sm text-game-ink-soft">
                  {result.status === "ok"
                    ? result.place === null
                      ? t.outOfTop
                      : t.place(result.place)
                    : t.outcome[result.status]}
                </span>
              </span>
            ) : (
              <span className="shrink-0 text-game-ink-soft tabular-nums">
                {hour.format(new Date(event.startsAt))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
