"use client";

import { memo, useCallback, useMemo, useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import type { CompetitionScope, CompetitionVenue } from "@/domain/competition";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";
import { MANAGER_PLAYER_CHOICES, seasonAdvice } from "@/domain/manager-league";
import { seasonRounds } from "@/domain/manager-schedule";
import {
  filterCompetitions,
  groupByMonth,
  isSearching,
  levelsOf,
  NO_FILTERS,
  quickSelections,
  type PickableCompetition,
  type PickerFilters,
  type QuickSelection,
} from "@/domain/season-picker";
import { cn } from "@/lib/utils";

const text = messages.seasonPicker;

/** How many months are open when the picker shows up. */
const OPEN_MONTHS = 2;

// The pills of the Jeu direction (#1617): gold with night ink when lit, an outline otherwise.
const chip = (active: boolean) =>
  cn(
    "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-game-gold-stroke",
    active
      ? "bg-game-gold font-extrabold text-game-night"
      : "border-[1.5px] border-game-edge-strong bg-transparent text-game-ink",
  );
const smallLabel = "text-xs font-bold text-game-ink-soft";
const GAME_TITLE = "font-game text-2xl leading-none font-black uppercase";
const inputClass =
  "min-h-11 rounded-xl border-2 border-game-edge-strong bg-game-inset px-3 text-base text-game-ink placeholder:text-game-ink-muted focus-visible:border-game-gold-stroke focus-visible:outline-none";
const textButton =
  "inline-flex min-h-11 items-center px-2 text-sm font-bold underline underline-offset-4 disabled:opacity-50";

const quickName = (selection: QuickSelection) =>
  selection.kind === "level" ? text.level(selection.level) : text.quick[selection.kind];

const sameIds = (ids: ReadonlySet<string>, selection: QuickSelection) =>
  ids.size === selection.ids.length && selection.ids.every((id) => ids.has(id));

/** One choice among a few, as pills: « Toutes · Internationales · France ». */
function Pills<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: V | null; label: string }[];
  value: V | null;
  onChange: (value: V | null) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value ?? "all"}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={chip(value === option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A competition of the list; memoised so that ticking one does not draw the others again. */
const CompetitionRow = memo(function CompetitionRow({
  competition,
  checked,
  onToggle,
}: {
  competition: PickableCompetition;
  checked: boolean;
  onToggle: (id: string, on: boolean) => void;
}) {
  const tile = text.dayTile(competition.firstEventAt);
  return (
    <li>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-game-gold-stroke">
        <span
          aria-hidden="true"
          className="flex h-[46px] w-11 shrink-0 flex-col items-center justify-center rounded-[10px] bg-game-inset"
        >
          <b className="font-game text-xl leading-none font-black tabular-nums">{tile.day}</b>
          <span className="text-[11px] text-game-ink-soft">{tile.month}</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="break-words text-[15px] font-extrabold">{competition.name}</span>
          <span className="break-words text-xs text-game-ink-soft">
            {[
              competition.city,
              competition.venue === "indoor" ? text.indoorChip : null,
              competition.scope === "france" ? text.franceChip : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onToggle(competition.id, event.target.checked)}
          className="size-6 shrink-0 accent-game-action"
        />
      </label>
    </li>
  );
});

/**
 * The number of players of a Manager league (#2100): 4, 6, 8 or 10, as four tiles; never fewer
 * than `atLeast`, the players already in.
 */
function PlayerCountPicker({
  value,
  atLeast,
  name,
  onChange,
}: {
  value: number;
  atLeast: number;
  name: string;
  onChange: (players: number) => void;
}) {
  const manager = messages.manager;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className={cn(GAME_TITLE, "pb-0.5")}>{manager.playersLabel}</legend>
      <p className="text-sm text-game-ink-soft">{manager.playersHint}</p>
      <div className="grid grid-cols-4 gap-2">
        {MANAGER_PLAYER_CHOICES.map((n) => (
          <label key={n} className="flex">
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              disabled={n < atLeast}
              onChange={() => onChange(n)}
              aria-label={manager.playersOption(n)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="flex min-h-14 flex-1 cursor-pointer items-center justify-center rounded-[14px] border-2 border-game-edge-strong font-game text-[26px] leading-none font-black peer-checked:border-game-gold peer-checked:bg-game-gold peer-checked:text-game-night peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-game-gold-stroke peer-disabled:cursor-not-allowed peer-disabled:opacity-40"
            >
              {n}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The Manager's three tiles, following the selection: competitions, format (gold), bonus. */
function SeasonTiles({ count, players }: { count: number; players: number }) {
  const manager = messages.manager;
  const advice = seasonAdvice(players, count);
  const format = advice.kind === "too-few" ? null : advice.format;
  const tile = "flex min-w-0 flex-col rounded-[14px] p-2.5";
  const value = "font-game text-[26px] leading-none font-black";
  return (
    <ul className="grid grid-cols-[1fr_1.6fr_1fr] gap-2">
      <li className={cn(tile, "bg-game-card ring-1 ring-game-edge")}>
        <b className={value}>{count}</b>
        <span className="text-xs text-game-ink-soft">{manager.tileCompetitions}</span>
      </li>
      <li className={cn(tile, "bg-game-gold text-game-night")}>
        <b className={cn(value, "break-words")}>
          {format ? manager.formatName[format.legs] : manager.formatNotYet}
        </b>
        <span className="text-xs">
          {format
            ? manager.formatDuels(format.duelDays)
            : advice.kind === "too-few" && manager.formatMissing(advice.missing)}
        </span>
      </li>
      <li className={cn(tile, "bg-game-card ring-1 ring-game-edge")}>
        <b className={value}>{format?.bonusDays ?? 0}</b>
        <span className="text-xs text-game-ink-soft">{manager.tileBonus}</span>
      </li>
    </ul>
  );
}

/** What the bar says: the count, and for the Manager the format and how to get a home-and-away. */
function Summary({
  count,
  minimum,
  players,
}: {
  count: number;
  minimum: number;
  players: number | null;
}) {
  if (players === null) {
    return (
      <p className="font-bold">
        {text.chosen(count)}
        {count < minimum && (
          <span className="block text-sm font-normal text-game-ink-soft">
            {text.atLeast(minimum)}
          </span>
        )}
      </p>
    );
  }
  const manager = messages.manager;
  const advice = seasonAdvice(players, count);
  if (advice.kind === "too-few") {
    return <p className="font-bold">{manager.seasonTooFew(advice.missing, players)}</p>;
  }
  const { format, toHomeAndAway } = advice;
  return (
    <div className="flex flex-col gap-0.5">
      <p className="font-bold">{manager.seasonFormat(count, players, format.legs)}</p>
      <p className="text-sm text-game-ink-soft">
        {manager.seasonPhrase(format.legs, format.duelDays, format.bonusDays)}
        {toHomeAndAway !== null && ` ${manager.seasonToHomeAndAway(toHomeAndAway)}`}
      </p>
    </div>
  );
}

/**
 * The competitions of a league (#663), Manager or predictions: quick selections built from the
 * data, a search with combinable filters, the list by month (the first two open), and a bar with
 * the count (for the Manager: the number of players first, then the format and how to get a
 * home-and-away, #2100) and the
 * submit button, disabled under the minimum. The bar stays at the end of the list, never stuck
 * over it, so that it covers no competition (#804, #980). Only competitions a league can be made of are given. The ticked
 * ones are sent as hidden fields named `name`, so a closed month still counts.
 */
export function SeasonCompetitionPicker({
  competitions,
  chosen,
  name,
  minimum = 1,
  players: manager,
  label,
  hint,
  footer,
  empty,
  submitLabel,
  pendingLabel,
  blocked = false,
}: {
  competitions: PickableCompetition[];
  chosen: readonly string[];
  /** The name of the hidden fields, one per ticked competition. */
  name: string;
  /** Below it, the submit button is disabled: 1 for a predictions league. */
  minimum?: number;
  /**
   * The Manager (#2100): the number of players chosen first (a radio field named `name`, never
   * under `atLeast`), then the format; the button waits for N − 1 competitions.
   */
  players?: { initial: number; atLeast: number; name: string };
  label: string;
  /** A line under the title; none for the league of predictions, whose text comes after its jokers. */
  hint?: string;
  /** Between the list and the bar (the jokers and the ranking text of a league being created). */
  footer?: ReactNode;
  /** Shown when there are fewer competitions than the minimum. */
  empty: string;
  submitLabel: string;
  pendingLabel: string;
  /** Another part of the form is not ready yet (a league's families, #613): the button waits. */
  blocked?: boolean;
}) {
  const [ids, setIds] = useState(() => new Set(chosen));
  const [players, setPlayers] = useState(manager?.initial ?? null);
  const needed = players === null ? minimum : seasonRounds(players, 1);
  const [filters, setFilters] = useState<PickerFilters>(NO_FILTERS);
  const quick = useMemo(() => quickSelections(competitions), [competitions]);
  const levels = useMemo(() => levelsOf(competitions), [competitions]);
  const [openMonths, setOpenMonths] = useState(
    () =>
      new Set(
        groupByMonth(competitions)
          .slice(0, OPEN_MONTHS)
          .map((g) => g.month),
      ),
  );
  const shown = useMemo(
    () => filterCompetitions(competitions, filters, ids),
    [competitions, filters, ids],
  );
  const months = useMemo(() => groupByMonth(shown), [shown]);
  const searching = isSearching(filters);
  const filtered = shown.length !== competitions.length;

  const toggle = useCallback(
    (id: string, on: boolean) =>
      setIds((current) => {
        const next = new Set(current);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  const setShown = (on: boolean) =>
    setIds((current) => {
      const next = new Set(current);
      for (const c of shown) {
        if (on) next.add(c.id);
        else next.delete(c.id);
      }
      return next;
    });
  const toggleMonth = (month: string) =>
    setOpenMonths((current) => {
      const next = new Set(current);
      if (next.has(month)) next.delete(month);
      else next.add(month);
      return next;
    });
  const set = <K extends keyof PickerFilters>(key: K, value: PickerFilters[K]) =>
    setFilters((current) => ({ ...current, [key]: value }));

  return (
    <>
      {manager && players !== null && (
        <PlayerCountPicker
          value={players}
          atLeast={manager.atLeast}
          name={manager.name}
          onChange={setPlayers}
        />
      )}
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className={cn(GAME_TITLE, "pb-0.5")}>{label}</legend>
        {hint && <p className="text-sm text-game-ink-soft">{hint}</p>}
        {players !== null && <SeasonTiles count={ids.size} players={players} />}
        {[...ids].map((id) => (
          <input key={id} type="hidden" name={name} value={id} />
        ))}
        {competitions.length < needed && (
          <p className="rounded-2xl bg-game-card px-3.5 py-3 text-sm ring-1 ring-game-edge">
            {empty}
          </p>
        )}

        {quick.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className={smallLabel}>{text.quickTitle}</p>
            <div
              role="group"
              aria-label={text.quickTitle}
              className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
            >
              {quick.map((selection) => {
                const active = sameIds(ids, selection);
                return (
                  <button
                    key={selection.kind === "level" ? `level-${selection.level}` : selection.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setIds(new Set(selection.ids))}
                    className={chip(active)}
                  >
                    {text.quickLabel(quickName(selection), selection.ids.length)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {competitions.length > 0 && (
          <div className="flex flex-col gap-2.5 rounded-2xl bg-game-card p-3 ring-1 ring-game-edge">
            <label className="flex flex-col gap-1">
              <span className="sr-only">{text.searchLabel}</span>
              <input
                type="search"
                value={filters.query}
                onChange={(event) => set("query", event.target.value)}
                placeholder={text.searchPlaceholder}
                aria-label={text.searchLabel}
                maxLength={SEARCH_MAX_LENGTH}
                autoComplete="off"
                className={cn(inputClass, "w-full")}
              />
            </label>
            <Pills<CompetitionScope>
              label={text.scopeLabel}
              value={filters.scope}
              onChange={(value) => set("scope", value)}
              options={[
                { value: null, label: text.scope.all },
                { value: "international", label: text.scope.international },
                { value: "france", label: text.scope.france },
              ]}
            />
            <Pills<CompetitionVenue>
              label={text.venueLabel}
              value={filters.venue}
              onChange={(value) => set("venue", value)}
              options={[
                { value: null, label: text.venue.all },
                { value: "indoor", label: text.venue.indoor },
                { value: "outdoor", label: text.venue.outdoor },
              ]}
            />
            {levels.length > 0 && (
              <label className="flex flex-col gap-1">
                <span className="sr-only">{text.levelLabel}</span>
                <select
                  value={filters.level ?? ""}
                  onChange={(event) => set("level", event.target.value || null)}
                  aria-label={text.levelLabel}
                  className={inputClass}
                >
                  <option value="">{text.levelAll}</option>
                  {levels.map((level) => (
                    <option key={level} value={level}>
                      {text.level(level)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
              <input
                type="checkbox"
                checked={filters.onlyChosen}
                onChange={(event) => set("onlyChosen", event.target.checked)}
                className="size-6 shrink-0 accent-game-action"
              />
              {text.onlyChosen}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="mr-auto text-sm text-game-ink-soft">
                {text.shown(shown.length, competitions.length)}
              </p>
              <button
                type="button"
                onClick={() => setShown(true)}
                disabled={shown.length === 0}
                className={textButton}
              >
                {text.checkShown}
              </button>
              <button
                type="button"
                onClick={() => setShown(false)}
                disabled={shown.length === 0}
                className={textButton}
              >
                {text.uncheckShown}
              </button>
            </div>
          </div>
        )}

        {competitions.length > 0 && months.length === 0 && (
          <div className="flex flex-col items-start gap-2 rounded-2xl bg-game-card px-3.5 py-3 text-sm ring-1 ring-game-edge">
            <p>{text.noMatch}</p>
            {filtered && (
              <button
                type="button"
                onClick={() => setFilters(NO_FILTERS)}
                className="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
              >
                {text.resetFilters}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {months.map((group) => {
            const open = searching || openMonths.has(group.month);
            const ticked = group.competitions.filter((c) => ids.has(c.id)).length;
            const monthName = text.month(group.month);
            const listId = `season-month-${group.month}`;
            return (
              <section key={group.month} className="flex flex-col gap-1.5">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={listId}
                  aria-label={text.monthToggle(monthName, ticked, group.competitions.length)}
                  onClick={() => toggleMonth(group.month)}
                  disabled={searching}
                  className="flex min-h-11 items-center gap-2 rounded-xl px-1 text-left focus-visible:outline-2 focus-visible:outline-game-gold-stroke"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "transition-transform motion-reduce:transition-none",
                      open && "rotate-90",
                    )}
                  >
                    ›
                  </span>
                  <span className="flex-1 text-xs font-extrabold text-game-ink-soft capitalize">
                    {monthName}
                  </span>
                  <span className="font-game text-base font-extrabold tabular-nums text-game-ink-soft">
                    {text.monthCount(ticked, group.competitions.length)}
                  </span>
                </button>
                {open && (
                  <ul
                    id={listId}
                    className="divide-y divide-game-edge overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge"
                  >
                    {group.competitions.map((c) => (
                      <CompetitionRow
                        key={c.id}
                        competition={c}
                        checked={ids.has(c.id)}
                        onToggle={toggle}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        {footer}

        <div className="flex flex-col gap-2 rounded-2xl bg-game-card p-3 text-game-ink ring-1 ring-game-edge">
          <div role="status" aria-live="polite">
            <Summary count={ids.size} minimum={minimum} players={players} />
          </div>
          <SubmitButton
            variant="game"
            pendingLabel={pendingLabel}
            disabled={blocked || ids.size < needed}
            className="min-h-14 w-full rounded-2xl text-[17px]"
          >
            {submitLabel}
          </SubmitButton>
        </div>
      </fieldset>
    </>
  );
}

/** While the competitions load. */
export function SeasonCompetitionPickerSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">{text.loading}</span>
      <div className="flex gap-2">
        {[0, 1, 2].map((n) => (
          <div
            key={n}
            className="h-11 w-32 animate-pulse rounded-full bg-game-card motion-reduce:animate-none"
          />
        ))}
      </div>
      <div className="h-40 animate-pulse rounded-2xl bg-game-card motion-reduce:animate-none" />
      {[0, 1, 2, 3].map((n) => (
        <div
          key={n}
          className="h-14 animate-pulse rounded-2xl bg-game-card motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
