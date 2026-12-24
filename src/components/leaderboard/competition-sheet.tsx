"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import {
  MoreButton,
  SeasonButton,
  SeasonSheet,
  useSeasonPaging,
} from "@/components/events/season-paging";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { FINISHED_PAGE_SIZE, plain } from "@/domain/competition-search";
import { seasonName } from "@/domain/season";
import { cn } from "@/lib/utils";

import { scopeChipClass } from "./scope-chips";
import { ChevronDown } from "@/components/game/icons";

/** A competition the sheet offers, its season, and where its ranking is. */
export type RankableCompetition = { slug: string; name: string; href: string; season: number };

/**
 * « Une compétition ▾ » (#1435): the last chip of « Général », which opens a sheet with the
 * competitions of one season, the most recent first, 10 then « Voir plus »; a search reaches every
 * season and names it (#2047). Choosing one shows its ranking, and its name in the chip. Nothing
 * shows when there is none.
 */
export function CompetitionSheet({
  competitions,
  preferredSeason,
  chosen,
}: {
  /** Every competition with finals, the most recent first. */
  competitions: RankableCompetition[];
  /** The season of the ranking shown: the sheet opens on it. */
  preferredSeason: number | null;
  /** The competition shown, if any: the chip names it. */
  chosen: { slug: string; name: string } | null;
}) {
  const text = messages.ranking.competitionSheet;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const seasons = [...new Set(competitions.map((c) => c.season))].sort((a, b) => b - a);
  const paging = useSeasonPaging(seasons, preferredSeason);
  const close = () => {
    paging.backToList();
    setOpen(false);
  };
  const words = plain(query).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const ofSeason = competitions.filter((c) => c.season === paging.season);
  const listed = searching
    ? competitions.filter((c) => words.every((w) => plain(c.name).includes(w)))
    : ofSeason.slice(0, FINISHED_PAGE_SIZE * paging.pages);
  const hidden = searching ? 0 : ofSeason.length - listed.length;
  if (competitions.length === 0 && !chosen) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-current={chosen ? "page" : undefined}
        onClick={() => setOpen(true)}
        className={cn(
          scopeChipClass,
          "max-w-full",
          chosen
            ? "bg-game-gold font-bold text-game-night"
            : "bg-game-card font-semibold text-game-ink ring-1 ring-game-chip-line ring-inset",
        )}
      >
        <span className="truncate">{text.chip(chosen?.name ?? null)}</span>
        <ChevronDown className="size-4 shrink-0" />
      </button>
      {open && paging.view === "seasons" ? (
        <SeasonSheet
          open
          onClose={close}
          seasons={seasons}
          season={paging.season}
          onPick={paging.pickSeason}
          onBack={paging.backToList}
        />
      ) : (
        <BottomSheet
          open={open}
          onClose={close}
          title={text.sheetTitle(searching ? listed.length : ofSeason.length)}
          header={
            <div className="flex flex-col gap-2">
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value.slice(0, 60));
                  paging.resetPages();
                }}
                maxLength={60}
                placeholder={text.search}
                aria-label={text.search}
                className="min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base text-card-foreground"
              />
              {!searching && paging.season !== null && seasons.length > 1 && (
                <SeasonButton season={paging.season} onClick={paging.openSeasons} />
              )}
            </div>
          }
        >
          {listed.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {searching ? text.searchEmpty : text.empty}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {listed.map((competition) => {
                const selected = competition.slug === chosen?.slug;
                return (
                  <li key={competition.slug}>
                    <Link
                      href={competition.href}
                      aria-current={selected ? "true" : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex min-h-14 items-center rounded-card px-4 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]",
                        selected ? "border-2 border-game-gold" : "border border-border",
                      )}
                    >
                      <span className="flex flex-col">
                        {competition.name}
                        {searching && (
                          <span className="text-sm font-normal text-muted-foreground">
                            {text.seasonLine(seasonName(competition.season))}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {hidden > 0 && (
            <div className="mt-3">
              <MoreButton hidden={hidden} onMore={paging.morePages} />
            </div>
          )}
        </BottomSheet>
      )}
    </>
  );
}
