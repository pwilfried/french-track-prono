import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Flag, Hourglass, Lock } from "@/components/game/icons";
import { SECTION_TITLE } from "@/components/game/section-title";
import { ChipStatus } from "@/components/ui/chip-status";
import type { DisciplineFamily } from "@/domain/discipline";
import { cn } from "@/lib/utils";

const text = messages.leagues;

export type LeagueEventItem = {
  id: string;
  slug: string;
  /** « 100 m hommes ». */
  name: string;
  /** Its competition and the family of its discipline (the « Pronos » tab, #1447). */
  competitionSlug?: string;
  family?: DisciplineFamily | null;
  /** ISO 8601. */
  startsAt: string;
  /** ISO 8601: predictions close then. */
  lockAt?: string;
  counts: boolean;
  /** Where it stands (#1155): result published, predictions closed, or still to come. */
  phase?: "finished" | "locked" | "upcoming";
  /** The winner of the final, once its result is published. */
  winner?: string | null;
};

const PHASE_ICON = { finished: Flag, locked: Lock, upcoming: Hourglass } as const;

/**
 * The finals of a league limited to families (#613). In the league, an event of another family is
 * greyed with « Hors ligue » and stays open to predictions; in the preview of « Ajouter une
 * famille », each event tells whether it would count (« Compte ») or not (« Ne compte pas »).
 */
export function LeagueEventList({
  events,
  variant = "league",
  title,
  leagueId,
}: {
  events: LeagueEventItem[];
  variant?: "league" | "preview";
  title: string;
  /**
   * The league the list is seen from: a finished final that counts opens its result in the league
   * (#1155); any other event opens with it as the league to count in (#1147).
   */
  leagueId?: string;
}) {
  const preview = variant === "preview";
  return (
    <section aria-labelledby={`league-events-${variant}`} className="flex flex-col gap-2">
      <h2
        id={`league-events-${variant}`}
        className={
          preview
            ? SECTION_TITLE
            : "text-xs font-bold uppercase tracking-wider text-muted-foreground"
        }
      >
        {title}
      </h2>
      {events.length === 0 ? (
        <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
          {preview ? text.previewEmpty : text.eventsEmpty}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  href={
                    leagueId && e.counts && e.phase === "finished"
                      ? `/ligues/${leagueId}/epreuves/${e.slug}`
                      : leagueId
                        ? `/epreuves/${e.slug}?ligue=${leagueId}`
                        : `/epreuves/${e.slug}`
                  }
                  className={cn(
                    "flex min-h-13 items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    preview && "border-game-edge bg-game-card text-game-ink",
                    !e.counts && !preview && "bg-muted text-muted-foreground",
                  )}
                >
                  {!preview && e.phase && (
                    <span
                      aria-hidden="true"
                      className="grid w-6 shrink-0 place-items-center text-lg"
                    >
                      {(() => {
                        const Phase = PHASE_ICON[e.phase];
                        return <Phase />;
                      })()}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{e.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {!preview && e.phase === "finished"
                        ? text.eventFinished(e.winner ?? null)
                        : !preview && e.phase === "locked"
                          ? text.eventLocked
                          : text.eventDay(e.startsAt)}
                    </span>
                  </span>
                  {preview ? (
                    <ChipStatus tone={e.counts ? "ok" : "neutral"}>
                      {e.counts ? text.previewCounts : text.previewNotCounted}
                    </ChipStatus>
                  ) : (
                    !e.counts && <ChipStatus tone="neutral">{text.outOfLeague}</ChipStatus>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {(preview || events.some((e) => !e.counts)) && (
            <p className="text-sm text-muted-foreground">
              {preview ? text.previewNote : text.outOfLeagueNote}
            </p>
          )}
        </>
      )}
    </section>
  );
}
