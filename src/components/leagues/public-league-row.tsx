import type { ReactNode } from "react";

import { Animal } from "@/components/band/animal";
import { messages } from "@/app/messages.fr";
import { ChipStatus } from "@/components/ui/chip-status";
import { animalOrHare } from "@/domain/band";
import { LEAGUE_FAMILIES, leagueFamilyAnimal, type LeagueFamily } from "@/domain/league-families";
import type { LeagueProgress } from "@/domain/league-list";

import { familyNames } from "./family-badge";

const text = messages.leagues;

/**
 * A public league of « Découvrir » (#662, #1616, Jeu direction): the animal of its first family,
 * name in Barlow Condensed capitals, « Sprint, 5 compétitions », the report flag on the right
 * (`report`); below, « 12/200 joueurs » with a gold gauge of the places taken, and « Rejoindre »
 * (`join`).
 */
export function PublicLeagueRow({
  name,
  memberCount,
  maxMembers,
  summary,
  families = [],
  lockedEvents = 0,
  progress,
  join,
  report,
}: {
  name: string;
  memberCount: number;
  maxMembers: number;
  summary: { count: number; start: string | null; end: string | null };
  families?: LeagueFamily[];
  /** Its events already locked (#1202): above 0, « Déjà lancée », a newcomer counts from the next. */
  lockedEvents?: number;
  /** The events that count in the league (#1256): « N jouées sur M », and the next one. */
  progress?: LeagueProgress;
  /** The join form. */
  join?: ReactNode;
  /** The report form. */
  report?: ReactNode;
}) {
  const fill = Math.min(100, Math.round((memberCount / maxMembers) * 100));
  const first = LEAGUE_FAMILIES.find((f) => families.includes(f));
  const animal = (first && leagueFamilyAnimal(first)) || animalOrHare(null);
  const sub = [
    ...(families.length > 0 ? [familyNames(families)] : []),
    summary.count === 0 ? text.noCompetitionTag : text.competitionCount(summary.count),
  ].join(", ");
  return (
    <div className="flex flex-col gap-2.5 rounded-[18px] bg-game-card p-3.5 ring-1 ring-game-edge">
      <div className="flex items-center gap-2.5">
        <Animal kind={animal} className="size-9" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 font-game text-xl leading-none font-black break-words uppercase">
            {name}
          </span>
          <span className="text-xs break-words text-game-ink-soft">{sub}</span>
        </span>
        {report}
      </div>
      {lockedEvents > 0 && (
        <>
          <span className="flex flex-wrap gap-1.5">
            <ChipStatus tone="hot">{text.started}</ChipStatus>
            <ChipStatus tone="ghost">
              {progress
                ? text.eventsPlayedOf(progress.played, progress.total)
                : text.eventsPlayed(lockedEvents)}
            </ChipStatus>
          </span>
          <span className="block text-xs break-words text-game-ink-soft">
            {progress?.next
              ? text.countsFromNextEvent(progress.next.name, text.shortWhen(progress.next.startsAt))
              : text.countsFromNext}
          </span>
        </>
      )}
      <div className="flex items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs text-game-ink-soft">
            <b className="font-game text-[15px] font-extrabold text-game-ink">
              {memberCount}/{maxMembers}
            </b>{" "}
            {text.playersWord(maxMembers)}
          </span>
          <span
            role="img"
            aria-label={text.fillLabel(memberCount, maxMembers)}
            className="block h-1.5 overflow-hidden rounded-full bg-game-track"
          >
            <span
              className="block h-full rounded-full bg-game-gold"
              style={{ width: `${fill}%` }}
            />
          </span>
        </span>
        {join}
      </div>
    </div>
  );
}

/** A row-shaped placeholder while the public leagues load. */
export function PublicLeagueRowSkeleton() {
  return (
    <div
      aria-hidden
      className="flex min-h-20 items-center gap-3 rounded-[18px] bg-game-card ring-1 ring-game-edge p-3.5 motion-safe:animate-pulse"
    >
      <span className="flex flex-1 flex-col gap-2">
        <span className="h-4 w-2/3 rounded bg-game-tile" />
        <span className="h-3 w-3/4 rounded bg-game-tile" />
        <span className="h-1.5 w-full rounded-full bg-game-tile" />
      </span>
      <span className="h-11 w-24 rounded-full bg-game-tile" />
    </div>
  );
}
