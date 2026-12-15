import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { Globe, Lock } from "@/components/game/icons";
import { Change } from "@/components/leaderboard/ranking-row";
import { LEAGUE_FAMILIES, type LeagueFamily } from "@/domain/league-families";
import { cn } from "@/lib/utils";

import { FamilyAnimals, familyNames } from "./family-badge";

const text = messages.leagues;

const familyNameList = (families: LeagueFamily[]) =>
  LEAGUE_FAMILIES.filter((f) => families.includes(f)).map((f) => text.family[f]);

/** « 12 compétitions, de déc. 2026 à avr. 2027 », or « Sans compétition » (#662, #708, #1616). */
export function leagueSummaryText(summary: {
  count: number;
  start: string | null;
  end: string | null;
}): string {
  if (summary.count === 0) return text.noCompetitionTag;
  return [
    text.competitionCount(summary.count),
    ...(summary.start && summary.end ? [text.period(summary.start, summary.end)] : []),
  ].join(", ");
}

/** « Privée » (padlock), « Publique » (globe) or « Officielle », outlined, next to a league name. */
function LeagueKindBadge({
  isPublic,
  isOfficial = false,
}: {
  isPublic: boolean;
  isOfficial?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1 self-start rounded-full px-2.5 py-0.5 text-xs font-bold text-game-ink-soft ring-1 ring-game-edge-strong ring-inset">
      {!isOfficial && (isPublic ? <Globe /> : <Lock />)}
      {isOfficial ? text.officialBadge : isPublic ? text.publicBadge : text.privateBadge}
    </span>
  );
}

/** One figure of a league card: « 10/50 », its small label under it. */
function Tile({ children, label }: { children: ReactNode; label: string }) {
  return (
    <span className="min-w-0 flex-1 rounded-xl bg-game-tile p-2">
      <span className="block font-game text-xl leading-[1.15] font-black">{children}</span>
      <span className="mt-0.5 block text-[11px] text-game-ink-soft">{label}</span>
    </span>
  );
}

/** « 10 » then « /50 » softer. */
function Ratio({ value, of }: { value: number; of?: number }) {
  return (
    <>
      {value}
      {of !== undefined && <span className="text-[15px] text-game-ink-soft">/{of}</span>}
    </>
  );
}

/**
 * One of the player's leagues in « Mes ligues » (#662, #1616, Jeu direction): name in Barlow
 * Condensed capitals, its kind and the animals of its families; on the right the player's place on a
 * bib (gold band for the first) out of the players, with its movement since yesterday (#551), or
 * « Pas encore classé »; three tiles (my points, players, events played); then the competition
 * under way (red dot) or the next one.
 */
export function LeagueCard({
  href,
  name,
  memberCount,
  summary,
  next = null,
  isPublic = false,
  isOfficial = false,
  families = [],
  standing,
  points = 0,
  progress,
  capacity,
  closed = false,
}: {
  href: string;
  name: string;
  memberCount: number;
  summary: { count: number; start: string | null; end: string | null };
  /** The competition under way (live) or coming first, with its first day (YYYY-MM-DD). */
  next?: { name: string; startsOn: string; live?: boolean } | null;
  isPublic?: boolean;
  isOfficial?: boolean;
  /** The families it is limited to (#613); none: all events, no animal. */
  families?: LeagueFamily[];
  standing: { rank: number; change: number | null } | null;
  /** My points in the league. */
  points?: number;
  /** « 5/38 » events played (#1256). */
  progress?: { played: number; total: number };
  /** Its player limit: « 10/50 » (none for the official league). */
  capacity?: number;
  /** A league closed by its admin (#1201): greyed, dashed. */
  closed?: boolean;
}) {
  const hasFamilies = families.length > 0;
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col gap-3 rounded-[20px] bg-game-card p-3.5 ring-1 ring-game-edge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold",
        closed && "border-2 border-dashed border-game-edge-strong bg-game-inset opacity-80 ring-0",
      )}
    >
      <span className="flex items-start gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="line-clamp-2 font-game text-2xl leading-none font-black break-words uppercase">
            {name}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <LeagueKindBadge isPublic={isPublic} isOfficial={isOfficial} />
            {hasFamilies && (
              <span
                aria-label={messages.leagues.familiesBadgeLabel(familyNameList(families))}
                className="inline-flex items-center gap-1.5 text-xs text-game-ink-soft"
              >
                <FamilyAnimals families={families} />
                {familyNames(families)}
              </span>
            )}
          </span>
        </span>
        {standing ? (
          <span className="flex shrink-0 flex-col items-center gap-1">
            <Bib
              number={text.rank(standing.rank)}
              size="lg"
              band={standing.rank === 1 ? "gold" : undefined}
              tone="plain"
            />
            <span className="text-xs text-game-ink-soft">{text.outOf(memberCount)}</span>
            {standing.change !== null && (
              <Change change={standing.change} className="block w-auto text-center" />
            )}
          </span>
        ) : (
          <span className="w-[68px] shrink-0 text-center text-xs leading-snug text-balance text-game-ink-soft">
            {text.notRanked}
          </span>
        )}
      </span>
      <span className="flex gap-1.5">
        <Tile label={text.myPointsTile}>
          <span className={points > 0 ? "rounded-md bg-game-gold px-1.5 text-game-night" : ""}>
            {text.pointsText(points)}
          </span>
        </Tile>
        <Tile label={text.playersTile}>
          <Ratio value={memberCount} of={capacity} />
        </Tile>
        {progress && progress.total > 0 && (
          <Tile label={text.eventsPlayedTile}>
            <Ratio value={progress.played} of={progress.total} />
          </Tile>
        )}
      </span>
      {next ? (
        next.live ? (
          <span className="flex items-center gap-2 text-[13px]">
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-game-action" />
            <span className="min-w-0 break-words">
              <b>{text.liveLabel}</b> <span className="text-game-ink-soft">{next.name}</span>
            </span>
          </span>
        ) : (
          <span className="block text-[13px] break-words text-game-ink-soft">
            {text.nextCompetition(next.name, next.startsOn)}
          </span>
        )
      ) : (
        <span className="block text-[13px] text-game-ink-soft">{leagueSummaryText(summary)}</span>
      )}
    </Link>
  );
}

/** A card-shaped placeholder while the leagues load. */
export function LeagueCardSkeleton() {
  return (
    <div
      aria-hidden
      className="flex min-h-24 items-center gap-3 rounded-[20px] bg-game-card p-3.5 ring-1 ring-game-edge motion-safe:animate-pulse"
    >
      <span className="flex flex-1 flex-col gap-2">
        <span className="h-4 w-2/3 rounded bg-game-tile" />
        <span className="h-3 w-1/2 rounded bg-game-tile" />
        <span className="h-3 w-1/3 rounded bg-game-tile" />
      </span>
      <span className="h-8 w-10 rounded bg-game-tile" />
    </div>
  );
}
