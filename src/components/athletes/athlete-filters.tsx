"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import {
  activeFilterCount,
  ATHLETE_SORTS,
  athleteListHref,
  effectiveSort,
  FILTER_ANIMALS,
  MAX_ATHLETE_QUERY,
  NO_ATHLETE_FILTER,
  PLAYER_LEVELS,
  type AthleteListFilters,
  type AthleteSort,
} from "@/domain/athlete-list";
import type { Animal as AnimalName } from "@/domain/band";
import { cn } from "@/lib/utils";

const text = messages.athletes;

const field =
  "h-11 rounded-xl border-2 border-game-edge-strong bg-game-card text-game-ink focus-visible:outline-2 focus-visible:outline-game-gold-stroke";

function Chip({
  on,
  onClick,
  animal,
  children,
}: {
  on: boolean;
  onClick: () => void;
  animal?: AnimalName;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full pr-3.5 text-sm font-bold whitespace-nowrap ring-1 ring-inset",
        animal ? "pl-1.5" : "pl-3.5",
        on
          ? "bg-game-gold text-game-night ring-game-gold"
          : "bg-transparent text-game-ink ring-game-chip-line",
      )}
    >
      {animal && <Animal kind={animal} className="size-7" />}
      {children}
    </button>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-3.5 first:mt-0">
      <legend className="text-sm font-bold">{title}</legend>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/**
 * The search, the sort and the filters of the Athletes view (#1345, mockup of 19 Dec. 2026). Each
 * change opens the new address, so filters and sort stay in the URL and a list can be shared.
 * The filters open in a bottom sheet: family (the animals of Ma bande), sex, country, the level
 * run in the reference season (one at a time) and the « Plus » toggles.
 */
export function AthleteFilters({
  filters,
  season,
}: {
  filters: AthleteListFilters;
  /** « 2025-26 »: the reference season the level reads. */
  season: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [query, setQuery] = useState(filters.query);
  const count = activeFilterCount(filters);

  const go = (next: AthleteListFilters) =>
    startTransition(() => router.push(athleteListHref({ ...next, page: 1 })));
  const toggle = <K extends keyof AthleteListFilters>(key: K, value: AthleteListFilters[K]) =>
    setDraft((d) => ({ ...d, [key]: d[key] === value ? NO_ATHLETE_FILTER[key] : value }));

  return (
    <div className="flex flex-col gap-2.5" aria-busy={pending}>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          go({ ...filters, query: query.trim() });
        }}
        className="relative"
      >
        <label htmlFor="athlete-search" className="sr-only">
          {text.searchLabel}
        </label>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="pointer-events-none absolute top-[15px] left-3.5 size-[18px] text-game-ink-soft"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <input
          id="athlete-search"
          type="search"
          name="q"
          enterKeyHint="search"
          maxLength={MAX_ATHLETE_QUERY}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={text.searchLabel}
          className={cn(field, "h-12 w-full pr-3.5 pl-10 text-base")}
        />
      </form>
      <div className="flex items-center gap-2">
        <label htmlFor="athlete-sort" className="text-sm text-game-ink-soft">
          {text.sortLabel}
        </label>
        <select
          id="athlete-sort"
          value={effectiveSort(filters)}
          disabled={filters.level !== null}
          onChange={(event) => go({ ...filters, sort: event.target.value as AthleteSort })}
          className={cn(field, "min-w-0 flex-1 px-2.5 text-[15px] font-semibold")}
        >
          {ATHLETE_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {text.sorts[sort]}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={count > 0 ? text.filtersCount(count) : text.filters}
          onClick={() => {
            setDraft(filters);
            setOpen(true);
          }}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ring-1 ring-inset",
            count > 0
              ? "bg-game-gold text-game-night ring-game-gold"
              : "text-game-ink ring-game-chip-line",
          )}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="size-4"
          >
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          {text.filters}
          {count > 0 && (
            <span className="font-game text-[17px] font-extrabold tabular-nums">{count}</span>
          )}
        </button>
      </div>

      <BottomSheet open={open} onClose={() => setOpen(false)} title={text.filters} game>
        <div className="px-4 pt-3 pb-6">
          <button
            type="button"
            onClick={() => setDraft({ ...NO_ATHLETE_FILTER, query: draft.query, sort: draft.sort })}
            className="mb-2 min-h-11 text-sm font-semibold text-game-ink underline underline-offset-2"
          >
            {text.clearFilters}
          </button>
          <Group title={text.groups.family}>
            {FILTER_ANIMALS.map((animal) => (
              <Chip
                key={animal}
                animal={animal}
                on={draft.animals.includes(animal)}
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    animals: d.animals.includes(animal)
                      ? d.animals.filter((a) => a !== animal)
                      : FILTER_ANIMALS.filter((a) => a === animal || d.animals.includes(a)),
                  }))
                }
              >
                {messages.band.families[animal]}
              </Chip>
            ))}
          </Group>
          <Group title={text.groups.sex}>
            {(["F", "M"] as const).map((sex) => (
              <Chip key={sex} on={draft.sex === sex} onClick={() => toggle("sex", sex)}>
                {text.sexes[sex]}
              </Chip>
            ))}
          </Group>
          <Group title={text.groups.country}>
            <Chip on={draft.france === true} onClick={() => toggle("france", true)}>
              {text.countries.france}
            </Chip>
            <Chip on={draft.france === false} onClick={() => toggle("france", false)}>
              {text.countries.others}
            </Chip>
          </Group>
          <Group title={text.groups.level(season)}>
            {PLAYER_LEVELS.map((level) => (
              <Chip key={level} on={draft.level === level} onClick={() => toggle("level", level)}>
                {messages.athleteRow.rateOf[level]}
              </Chip>
            ))}
          </Group>
          <Group title={text.groups.more}>
            <Chip on={draft.regular} onClick={() => toggle("regular", true)}>
              {text.regular}
            </Chip>
            <Chip on={draft.cheap} onClick={() => toggle("cheap", true)}>
              {text.cheap}
            </Chip>
          </Group>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setOpen(false);
              go({ ...draft, query: filters.query });
            }}
            className="mt-5 h-[52px] w-full rounded-xl bg-game-action text-base font-bold text-white shadow-[0_3px_0_var(--game-action-shadow)] disabled:opacity-60"
          >
            {text.seeAthletes}
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
