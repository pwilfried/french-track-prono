"use client";

import { useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { PUBLIC_LEAGUE_MAX_MEMBERS } from "@/domain/league";
import type { LeagueFamily } from "@/domain/league-families";
import type { LeagueProgress } from "@/domain/league-list";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";
import {
  discoverLeagues,
  leagueFamiliesIn,
  PUBLIC_LEAGUE_SORTS,
  type PublicLeagueSort,
} from "@/domain/league-list";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { Search } from "@/components/game/icons";
import { FilterChips } from "@/components/ui/filter-chips";
import { leagueFamilyAnimal } from "@/domain/league-families";

import { PublicLeagueRow } from "./public-league-row";

const text = messages.leagues;

/** The list shows this many leagues at first, and adds as many at each « Voir plus » (#1877). */
export const DISCOVER_PAGE_SIZE = 10;

export type DiscoverableRow = {
  id: string;
  name: string;
  memberCount: number;
  createdAt: string;
  families?: LeagueFamily[];
  summary: { count: number; start: string | null; end: string | null };
  /** Its events already locked (#1202). */
  lockedEvents?: number;
  /** Played, in all and next, for the events of its families (#1256). */
  progress?: LeagueProgress;
  /** Its join and report forms. */
  join?: ReactNode;
  report?: ReactNode;
};

/**
 * The public leagues of « Découvrir » (#662): search by name, filter by family (those present),
 * sort (places left by default), then the rows. `notice` when there is no league to join at all.
 */
export function DiscoverLeagues({
  leagues,
  notice,
}: {
  leagues: DiscoverableRow[];
  notice: string;
}) {
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState<LeagueFamily | "all">("all");
  const [sort, setSort] = useState<PublicLeagueSort>("places");
  const [visible, setVisible] = useState(DISCOVER_PAGE_SIZE);

  if (leagues.length === 0) {
    return <p className="rounded-[18px] bg-game-card p-4 text-sm text-game-ink-soft">{notice}</p>;
  }
  const families = leagueFamiliesIn(leagues);
  const shown = discoverLeagues(leagues, { query, family, sort });
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-3 left-3.5 size-[18px] text-game-ink-soft" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisible(DISCOVER_PAGE_SIZE);
          }}
          placeholder={text.searchPlaceholder}
          aria-label={text.searchLabel}
          maxLength={SEARCH_MAX_LENGTH}
          autoComplete="off"
          className="h-11 w-full rounded-xl border-2 border-game-edge-strong bg-game-nav py-0 pr-3 pl-10 text-base text-game-ink placeholder:text-game-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
        />
      </div>
      <FilterChips
        label={text.familyFilterLabel}
        selected={family}
        onSelect={(id) => {
          setFamily(id as LeagueFamily | "all");
          setVisible(DISCOVER_PAGE_SIZE);
        }}
        chips={
          families.length > 0
            ? [
                { id: "all", label: text.allFamilies },
                ...families.map((f) => ({
                  id: f,
                  label: text.family[f],
                  animal: leagueFamilyAnimal(f) ?? undefined,
                })),
              ]
            : []
        }
      />
      <label className="flex items-center justify-between gap-2 text-[13px] text-game-ink-soft">
        {text.sortLabel}
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as PublicLeagueSort);
            setVisible(DISCOVER_PAGE_SIZE);
          }}
          className="min-h-11 rounded-xl border-2 border-game-edge-strong bg-game-nav px-2.5 text-sm font-bold text-game-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
        >
          {PUBLIC_LEAGUE_SORTS.map((s) => (
            <option key={s} value={s}>
              {text.sorts[s]}
            </option>
          ))}
        </select>
      </label>
      {shown.length === 0 ? (
        <p role="status" className="rounded-[18px] bg-game-card p-4 text-sm text-game-ink-soft">
          {text.noMatch}
        </p>
      ) : (
        <ul aria-label={text.publicTitle} className="flex flex-col gap-2">
          {shown.slice(0, visible).map((league) => (
            <li key={league.id}>
              <PublicLeagueRow
                name={league.name}
                memberCount={league.memberCount}
                maxMembers={PUBLIC_LEAGUE_MAX_MEMBERS}
                summary={league.summary}
                families={league.families}
                lockedEvents={league.lockedEvents}
                progress={league.progress}
                join={league.join}
                report={league.report}
              />
            </li>
          ))}
        </ul>
      )}
      {shown.length > visible && (
        <button
          type="button"
          className={GAME_OUTLINE_BUTTON}
          onClick={() => setVisible((n) => n + DISCOVER_PAGE_SIZE)}
        >
          {messages.leagues.feed.more}
        </button>
      )}
    </div>
  );
}
