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
import { competitionSeason, seasonName, type SeasonCutover } from "@/domain/season";
import { cn } from "@/lib/utils";

import { myPredictionsHref } from "./href";

const text = messages.myPredictions.scored;

const rowClass =
  "flex min-h-14 flex-col justify-center rounded-card border px-4 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]";

/**
 * The « Compétition » choice of « Corrigés » (#1347, #2047): a button that opens a sheet with
 * « Toutes », then the competitions of one season, the most recent first, 10 then « Voir plus »;
 * a search reaches every season and names it, like the other competition pickers.
 */
export function CompetitionSelect({
  competitions,
  selected,
  cutover,
  preferredSeason,
}: {
  /** The most recent first. */
  competitions: { slug: string; name: string; endsOn: string }[];
  selected: string | null;
  cutover: SeasonCutover;
  /** The season the list opens on, when no competition is chosen. */
  preferredSeason: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const withSeason = competitions.map((c) => ({ ...c, season: competitionSeason(c, cutover) }));
  const seasons = [...new Set(withSeason.map((c) => c.season))].sort((a, b) => b - a);
  const chosen = withSeason.find((c) => c.slug === selected) ?? null;
  const paging = useSeasonPaging(seasons, chosen?.season ?? preferredSeason);
  const close = () => {
    paging.backToList();
    setOpen(false);
  };
  const words = plain(query).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const ofSeason = withSeason.filter((c) => c.season === paging.season);
  const listed = searching
    ? withSeason.filter((c) => words.every((w) => plain(c.name).includes(w)))
    : ofSeason.slice(0, FINISHED_PAGE_SIZE * paging.pages);
  const hidden = searching ? 0 : ofSeason.length - listed.length;

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-bold uppercase tracking-wide text-game-ink-muted">
        {text.competition}
      </span>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-game-card px-3 text-left text-sm font-semibold text-game-ink ring-1 ring-game-edge ring-inset"
      >
        <span className="truncate">{chosen?.name ?? text.all}</span>
        <span aria-hidden="true">▾</span>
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
          title={text.sheetTitle}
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
          <ul className="flex flex-col gap-2">
            {!searching && (
              <li>
                <Link
                  href={myPredictionsHref("scored", { competition: null })}
                  aria-current={selected === null ? "true" : undefined}
                  onClick={close}
                  className={cn(
                    rowClass,
                    selected === null ? "border-2 border-game-gold" : "border-border",
                  )}
                >
                  {text.all}
                </Link>
              </li>
            )}
            {listed.map((c) => (
              <li key={c.slug}>
                <Link
                  href={myPredictionsHref("scored", { competition: c.slug })}
                  aria-current={c.slug === selected ? "true" : undefined}
                  onClick={close}
                  className={cn(
                    rowClass,
                    c.slug === selected ? "border-2 border-game-gold" : "border-border",
                  )}
                >
                  {c.name}
                  {searching && (
                    <span className="text-sm font-normal text-muted-foreground">
                      {text.seasonLine(seasonName(c.season))}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {searching && listed.length === 0 && (
            <p className="text-sm text-muted-foreground">{text.searchEmpty}</p>
          )}
          {hidden > 0 && (
            <div className="mt-3">
              <MoreButton hidden={hidden} onMore={paging.morePages} />
            </div>
          )}
        </BottomSheet>
      )}
    </div>
  );
}
