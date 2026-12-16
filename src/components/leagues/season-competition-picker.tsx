"use client";

import { memo, useCallback, useMemo, useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import type { CompetitionScope, CompetitionVenue } from "@/domain/competition";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";
import { MANAGER_LEAGUE_MAX, seasonAdvice } from "@/domain/manager-league";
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
              .join(" · ")}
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

/** The Manager's three tiles, following the selection: competitions, players (gold), matchdays. */
function SeasonTiles({ count }: { count: number }) {
  const advice = seasonAdvice(count);
  const format = advice.kind === "too-few" ? null : advice.format;
  const tiles = [
    { value: count, label: messages.manager.tileCompetitions },
    { value: format?.players ?? 0, label: messages.manager.tilePlayers, gold: true },
    { value: format ? format.duelDays + format.bonusDays : 0, label: messages.manager.tileDays },
  ];
  return (
    <ul className="grid grid-cols-3 gap-2">
      {tiles.map(({ value, label, gold }) => (
        <li
          key={label}
          className={cn(
            "flex min-w-0 flex-col rounded-[14px] p-2.5",
            gold ? "bg-game-gold text-game-night" : "bg-game-card ring-1 ring-game-edge",
          )}
        >
          <b className="font-game text-[26px] leading-none font-black">{value}</b>
          <span className={cn("text-xs", !gold && "text-game-ink-soft")}>{label}</span>
        </li>
      ))}
    </ul>
  );
}

/** What the bar says: the count, and for the Manager the format and how to land exactly. */
function Summary({
  count,
  minimum,
  withFormat,
}: {
  count: number;
  minimum: number;
  withFormat: boolean;
}) {
  if (!withFormat) {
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
  const advice = seasonAdvice(count);
  if (advice.kind === "too-few") {
    return <p className="font-bold">{messages.manager.seasonTooFew(count)}</p>;
  }
  const { format, next, trim } = advice;
  return (
    <div className="flex flex-col gap-0.5">
      <p className="font-bold">
        {messages.manager.seasonFormat(count, format.players, format.duelDays, format.bonusDays)}
      </p>
      <p className="text-sm text-game-ink-soft">
        {next
          ? messages.manager.seasonMore(next.missing, next.players)
          : messages.manager.seasonCap(MANAGER_LEAGUE_MAX)}
        {trim > 0 && ` ${messages.manager.seasonTrim(trim)}`}
      </p>
    </div>
  );
}

/**
 * The competitions of a league (#663), Manager or predictions: quick selections built from the
 * data, a search with combinable filters, the list by month (the first two open), and a bar with
 * the count (for the Manager: the players and matchdays, and how to land exactly) and the
 * submit button, disabled under the minimum. The bar stays at the end of the list, never stuck
 * over it, so that it covers no competition (#804, #980). Only competitions not finished are given. The ticked
 * ones are sent as hidden fields named `name`, so a closed month still counts.
 */
export function SeasonCompetitionPicker({
  competitions,
  chosen,
  name,
  minimum,
  withFormat = false,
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
  /** Below it, the submit button is disabled: 6 for the Manager, 1 for a predictions league. */
  minimum: number;
  /** The Manager: « N compétitions → J joueurs · D journées (+ B bonus) » and the advice. */
  withFormat?: boolean;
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
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className={cn(GAME_TITLE, "pb-0.5")}>{label}</legend>
      {hint && <p className="text-sm text-game-ink-soft">{hint}</p>}
      {withFormat && <SeasonTiles count={ids.size} />}
      {[...ids].map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
      {competitions.length < minimum && (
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
          <Summary count={ids.size} minimum={minimum} withFormat={withFormat} />
        </div>
        <SubmitButton
          variant="game"
          pendingLabel={pendingLabel}
          disabled={blocked || ids.size < minimum}
          className="min-h-14 w-full rounded-2xl text-[17px]"
        >
          {submitLabel}
        </SubmitButton>
      </div>
    </fieldset>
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
