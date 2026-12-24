"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { CompetitionScope, CompetitionVenue } from "@/domain/competition";
import {
  FINISHED_PAGE_SIZE,
  competitionGroups,
  finishedSeasons,
  searchResults,
  seasonShown,
} from "@/domain/competition-search";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";
import { seasonName, type SeasonCutover } from "@/domain/season";
import { cn } from "@/lib/utils";

import { BottomSheet } from "../ui/bottom-sheet";
import { ChevronDown } from "../game/icons";
import { ChipStatus } from "../ui/chip-status";
import { segmentSurface, segmentedTrack } from "../ui/view-tabs";
import { DateTile } from "./date-tile";
import { VenueChip } from "./venue-chip";

const text = messages.competitions;

/** What the head card and the sheet show of a competition. */
export type SheetCompetition = {
  slug: string;
  name: string;
  city: string | null;
  scope: CompetitionScope;
  venue: CompetitionVenue;
  startsOn: string;
  endsOn: string;
  /** The finals: the events players predict. None yet: « programme à venir ». */
  finals: number;
};

type ScopeFilter = CompetitionScope | "all";
const SCOPE_FILTERS: ScopeFilter[] = ["all", "international", "france"];

/**
 * « Choisir une compétition » (#659): a bottom sheet over the tab (`BottomSheet`). Search by
 * name or city, filter by kind, then my leagues' competitions and the others by month; the one
 * shown is ticked. Each line is a link (`hrefOf`), so the page reloads on the competition chosen.
 */
export function CompetitionSheet({
  open,
  onClose,
  competitions,
  myLeagueSlugs,
  selected,
  today,
  cutover,
  preferredSeason,
  hrefOf = (slug) => `/competitions?competition=${encodeURIComponent(slug)}`,
}: {
  open: boolean;
  onClose: () => void;
  competitions: SheetCompetition[];
  myLeagueSlugs: string[];
  selected: string;
  /** YYYY-MM-DD: the competitions over before it go to « Terminées ». */
  today: string;
  /** The season cutover, to put each competition in its season (#2046). */
  cutover: SeasonCutover;
  /** The season the finished competitions open on: `displayedSeason()` (#2046). */
  preferredSeason: number;
  hrefOf?: (slug: string) => string;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [pickedSeason, setPickedSeason] = useState<number | null>(null);
  const [view, setView] = useState<"list" | "seasons">("list");
  const [pages, setPages] = useState(1);

  const seasons = finishedSeasons(competitions, today, cutover);
  const season = seasonShown(
    seasons,
    pickedSeason !== null && seasons.includes(pickedSeason) ? pickedSeason : preferredSeason,
  );
  const searching = query.trim() !== "";
  const close = () => {
    setView("list");
    onClose();
  };
  const changeSeason = (next: number) => {
    setPickedSeason(next);
    setPages(1);
    setView("list");
  };
  const line = (c: SheetCompetition, state?: string) => (
    <li key={c.slug}>
      <SheetLine
        competition={c}
        href={hrefOf(c.slug)}
        selected={c.slug === selected}
        onPick={close}
        state={state}
      />
    </li>
  );

  if (view === "seasons") {
    return (
      <BottomSheet open={open} onClose={close} title={text.sheet.seasonTitle}>
        <button
          type="button"
          onClick={() => setView("list")}
          className="mb-3 min-h-11 rounded-full px-3 text-sm font-bold underline"
        >
          {text.sheet.back}
        </button>
        <p className="mb-3 text-sm text-muted-foreground">{text.sheet.seasonIntro}</p>
        <ul className="flex flex-col gap-1.5">
          {seasons.map((s) => (
            <li key={s}>
              <button
                type="button"
                aria-pressed={s === season}
                onClick={() => changeSeason(s)}
                className={cn(
                  "flex min-h-14 w-full items-center justify-between rounded-2xl border-2 px-4 py-2 text-left font-bold",
                  s === season ? "border-brand bg-brand-soft" : "border-transparent bg-card",
                )}
              >
                {messages.seasonChoice.name(seasonName(s))}
                {s === season && <span aria-hidden="true">✓</span>}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    );
  }

  const results = searching ? searchResults(competitions, query, scope, cutover) : [];
  const groups = searching
    ? []
    : competitionGroups(
        competitions.filter((c) => scope === "all" || c.scope === scope),
        myLeagueSlugs,
        today,
        { season, cutover, limit: FINISHED_PAGE_SIZE * pages },
      );

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title={text.sheet.title}
      header={
        <>
          <SheetSearch value={query} onChange={setQuery} />
          <div
            role="radiogroup"
            aria-label={text.sheet.scopeLabel}
            className={cn(segmentedTrack, "grid-cols-3")}
          >
            {SCOPE_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={s === scope}
                onClick={() => {
                  setScope(s);
                  setPages(1);
                }}
                className={cn(
                  "min-h-11 rounded-full text-sm font-semibold",
                  segmentSurface(s === scope),
                )}
              >
                {text.sheet.scope[s]}
              </button>
            ))}
          </div>
          {!searching && season !== null && seasons.length > 1 && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setView("seasons")}
              className="flex min-h-11 w-full items-center justify-between rounded-full border border-border bg-card px-4 font-bold"
            >
              {messages.seasonChoice.name(seasonName(season))}
              <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
            </button>
          )}
        </>
      }
    >
      {searching ? (
        results.length === 0 ? (
          <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
            {text.sheet.none}
          </p>
        ) : (
          <>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              {text.sheet.results(results.length)}
            </p>
            <ul className="flex flex-col gap-1.5">
              {results.map(({ competition: c, season: s }) =>
                line(c, text.sheet.resultState(stateOf(c, today), seasonName(s))),
              )}
            </ul>
          </>
        )
      ) : groups.length === 0 ? (
        <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">{text.sheet.none}</p>
      ) : (
        groups.map((group) => (
          <SheetGroup
            key={group.month ?? group.kind}
            label={
              group.kind === "month"
                ? text.month(group.month)
                : group.kind === "mine"
                  ? text.sheet.mine
                  : text.sheet.past
            }
            more={
              group.kind === "past" && group.hidden > 0
                ? { label: text.sheet.more(group.hidden), onMore: () => setPages(pages + 1) }
                : undefined
            }
          >
            {group.competitions.map((c) => line(c))}
          </SheetGroup>
        ))
      )}
    </BottomSheet>
  );
}

const stateOf = (c: SheetCompetition, today: string): "coming" | "live" | "over" =>
  c.endsOn < today ? "over" : c.startsOn > today ? "coming" : "live";

/** The search field of a sheet: by competition name or city. */
export function SheetSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={text.sheet.search}
      placeholder={text.sheet.search}
      maxLength={SEARCH_MAX_LENGTH}
      autoComplete="off"
      className="min-h-11 w-full rounded-full border border-border bg-card px-4 text-base"
    />
  );
}

/** A titled group of lines in a sheet. */
export function SheetGroup({
  label,
  children,
  more,
}: {
  label: string;
  children: ReactNode;
  /** A « Voir plus » button under the list (#2046). */
  more?: { label: string; onMore: () => void };
}) {
  return (
    <section className="mb-4 flex flex-col gap-1.5">
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</h3>
      <ul className="flex flex-col gap-1.5">{children}</ul>
      {more && (
        <button
          type="button"
          onClick={more.onMore}
          className="min-h-11 w-full rounded-full border border-border font-bold"
        >
          {more.label}
        </button>
      )}
    </section>
  );
}

/** A line of a sheet, ticked when it is the one shown (`aria-current`). */
export function SheetLink({
  href,
  selected,
  onPick,
  children,
}: {
  href: string;
  selected: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onPick}
      aria-current={selected ? "page" : undefined}
      className={cn(
        "flex min-h-16 items-center gap-3 rounded-2xl border-2 px-3 py-2",
        selected ? "border-brand bg-brand-soft" : "border-transparent bg-card",
      )}
    >
      {children}
      {selected && (
        <span className="font-bold text-brand-ink">
          <span aria-hidden="true">✓</span>
          <span className="sr-only">{text.sheet.shown}</span>
        </span>
      )}
    </Link>
  );
}

/** A competition in a sheet: its first day, name, city, venue and number of events. */
export function SheetLine({
  competition: c,
  href,
  selected,
  onPick,
  state,
}: {
  competition: SheetCompetition;
  href: string;
  selected: boolean;
  onPick: () => void;
  /** A line under the name instead of the details: the state and season in a search (#2046). */
  state?: string;
}) {
  return (
    <SheetLink href={href} selected={selected} onPick={onPick}>
      <DateTile date={c.startsOn} className="size-11" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold leading-tight [overflow-wrap:anywhere]">{c.name}</span>
        {state ? (
          <span className="text-sm text-muted-foreground">{state}</span>
        ) : (
          <span className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            {c.city && <span>{c.city}</span>}
            <VenueChip venue={c.venue} className="py-0.5" />
            {c.scope === "france" && (
              <ChipStatus tone="neutral" className="py-0.5">
                {text.sheet.france}
              </ChipStatus>
            )}
            <span>{messages.start.program(c.finals)}</span>
          </span>
        )}
      </span>
    </SheetLink>
  );
}
