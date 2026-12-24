"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import {
  MoreButton,
  SeasonButton,
  SeasonSheet,
  useSeasonPaging,
} from "@/components/events/season-paging";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { FINISHED_PAGE_SIZE } from "@/domain/competition-search";
import { seasonName } from "@/domain/season";
import { cn } from "@/lib/utils";

const text = messages.leagues.pronos;

/** One choice of the sheet: its name, the line under it, where it leads. */
export type CompetitionChoice = {
  key: string;
  name: string;
  sub: string;
  href: string;
  /** The season of a finished competition: one season at a time, searches reach all (#2047). */
  season?: number;
};

/** Case and accents aside: « rome » finds « Golden Gala Rome », « ostrava » finds « Ostrava ». */
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * « Compétition · <nom> · Changer » (#1447): one button that opens the sheet « Choisir une
 * compétition », a search field, then « Tout ce qui se joue maintenant » and the competitions in
 * progress, to come and finished. Usable with 20+ competitions: the search filters as one types.
 * The sheet keeps the focus inside, Escape closes it and the focus goes back to the button.
 */
export function CompetitionPicker({
  current,
  now,
  groups,
  preferredSeason = null,
  defaultOpen = false,
}: {
  /** The choice shown on the button. */
  current: CompetitionChoice;
  /** « Tout ce qui se joue maintenant ». */
  now: CompetitionChoice;
  groups: {
    current: CompetitionChoice[];
    coming: CompetitionChoice[];
    finished: CompetitionChoice[];
  };
  /** The season the finished competitions open on: `displayedSeason()` (#2047). */
  preferredSeason?: number | null;
  /** Opened at first (stories). */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const seasons = [
    ...new Set(groups.finished.flatMap((c) => (c.season === undefined ? [] : [c.season]))),
  ].sort((a, b) => b - a);
  const paging = useSeasonPaging(seasons, preferredSeason);
  const close = () => {
    paging.backToList();
    setOpen(false);
  };
  // Once the sheet has closed (its own effect runs first), the focus goes back to the button.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const wanted = fold(query.trim());
  const keep = (choices: CompetitionChoice[]) =>
    wanted ? choices.filter((c) => fold(c.name).includes(wanted)) : choices;
  // Without a search, one season of finished competitions, 10 then « Voir plus »; a search
  // reaches every season and names it (#2047).
  const inSeason = groups.finished.filter(
    (c) => paging.season === null || c.season === undefined || c.season === paging.season,
  );
  const finished = wanted
    ? groups.finished.map((c) =>
        c.season === undefined
          ? c
          : { ...c, sub: `${c.sub}, ${messages.seasonChoice.name(seasonName(c.season))}` },
      )
    : inSeason.slice(0, FINISHED_PAGE_SIZE * paging.pages);
  const hidden = wanted ? 0 : inSeason.length - finished.length;
  const shown = [
    { key: "current", title: text.groups.current, choices: keep(groups.current) },
    { key: "coming", title: text.groups.coming, choices: keep(groups.coming) },
    { key: "finished", title: text.groups.finished, choices: keep(finished) },
  ].filter((g) => g.choices.length > 0);
  const showNow = !wanted || fold(now.name).includes(wanted);

  if (paging.view === "seasons") {
    return (
      <SeasonSheet
        open={open}
        onClose={close}
        seasons={seasons}
        season={paging.season}
        onPick={paging.pickSeason}
        onBack={paging.backToList}
      />
    );
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={text.changeLabel(current.name)}
        onClick={() => setOpen(true)}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-game-edge bg-game-card px-3.5 py-2 text-left text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
      >
        <StadiumIcon />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold text-game-ink-soft">{text.competition}</span>
          <span className="block truncate font-bold">{current.name}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-game-ink-soft">
          {text.change} <span aria-hidden>▾</span>
        </span>
      </button>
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
            {!wanted && paging.season !== null && seasons.length > 1 && (
              <SeasonButton season={paging.season} onClick={paging.openSeasons} />
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          {showNow && (
            <ul className="flex flex-col">
              <Choice choice={now} active={current.key === now.key} onPick={close} />
            </ul>
          )}
          {shown.map((group) => (
            <section key={group.key} aria-labelledby={`competition-group-${group.key}`}>
              <h3
                id={`competition-group-${group.key}`}
                className="pb-1 text-xs font-bold tracking-wider text-muted-foreground uppercase"
              >
                {group.title}
              </h3>
              <ul className="flex flex-col">
                {group.choices.map((c) => (
                  <Choice key={c.key} choice={c} active={current.key === c.key} onPick={close} />
                ))}
              </ul>
              {group.key === "finished" && hidden > 0 && (
                <MoreButton hidden={hidden} onMore={paging.morePages} />
              )}
            </section>
          ))}
          {!showNow && shown.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {text.searchEmpty}
            </p>
          )}
        </div>
      </BottomSheet>
    </>
  );
}

function Choice({
  choice,
  active,
  onPick,
}: {
  choice: CompetitionChoice;
  active: boolean;
  onPick: () => void;
}) {
  return (
    <li>
      <Link
        href={choice.href}
        aria-current={active ? "true" : undefined}
        onClick={onPick}
        className={cn(
          "flex min-h-13 flex-col justify-center rounded-xl px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          active && "bg-muted ring-1 ring-border",
        )}
      >
        <span className="font-bold break-words">{choice.name}</span>
        <span className="text-sm text-muted-foreground">{choice.sub}</span>
      </Link>
    </li>
  );
}

function StadiumIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-6 shrink-0 text-game-gold-text"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="12" cy="13" rx="9" ry="5" />
      <ellipse cx="12" cy="13" rx="4.5" ry="2" />
      <path d="M3 13v3c0 2.8 4 5 9 5s9-2.2 9-5v-3M12 3v5M12 3l4 1.5L12 6" />
    </svg>
  );
}
