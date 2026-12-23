"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import {
  activeCatalogueFilters,
  CATALOGUE_SORTS,
  catalogueQuery,
  PARTICIPATION_FILTERS,
  type CatalogueParams,
} from "@/domain/manager-catalogue";
import { MANAGER_SEXES } from "@/domain/manager-rules";
import { cn } from "@/lib/utils";

const text = messages.catalogue;

function Option({
  type,
  name,
  value,
  checked,
  onChange,
  children,
}: {
  type: "radio" | "checkbox";
  name?: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "inline-flex min-h-11 cursor-pointer items-center rounded-full px-3.5 text-sm font-bold ring-1 ring-inset has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-game-gold-stroke",
        checked
          ? "bg-game-gold text-game-night ring-game-gold"
          : "bg-transparent text-game-ink ring-game-chip-line",
      )}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      {children}
    </label>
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
 * The « Filtres » button, with its number of filters, of the mercato catalogue and its sheet (#2067): sort, discipline (once
 * a family is chosen), sex, participation and the toggles. Picking changes nothing on the page;
 * « Voir les N athlètes » opens the new address, once. The sheet is a real GET form of the same
 * fields, and the number comes from the server for the filters picked so far.
 */
export function CatalogueFilterSheet({
  leagueId,
  query,
  params,
  total,
  disciplines,
  showBudget,
  showBids,
  countAction,
}: {
  leagueId: string;
  /** The search, kept when the filters apply. */
  query: string;
  /** What the address says now. */
  params: CatalogueParams;
  /** The athletes listed now. */
  total: number | null;
  /** Of the chosen family; empty when none. */
  disciplines: string[];
  showBudget: boolean;
  showBids: boolean;
  /** Counts the athletes of the picked filters (a server action; a fake in a story). */
  countAction: (data: FormData) => Promise<number | null>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(params);
  const [count, setCount] = useState<number | null>(total);
  const [navigating, startNavigation] = useTransition();
  const asked = useRef(0);
  const activeCount = activeCatalogueFilters(params);
  const change = (next: Partial<CatalogueParams>) => setDraft((d) => ({ ...d, ...next }));

  // The number follows the picks; an answer that comes late is dropped.
  useEffect(() => {
    if (!open) return;
    const turn = ++asked.current;
    const data = new FormData();
    data.set("league", leagueId);
    data.set("q", query);
    for (const [key, value] of new URLSearchParams(catalogueQuery("", draft))) data.set(key, value);
    countAction(data)
      .then((n) => {
        if (turn === asked.current) setCount(n);
      })
      .catch(() => {
        if (turn === asked.current) setCount(null);
      });
  }, [open, draft, leagueId, query, countAction]);

  const reset = () =>
    change({
      discipline: null,
      sex: null,
      participation: null,
      availableOnly: true,
      inBudget: false,
      myBids: false,
    });

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={activeCount > 0 ? text.filtersCount(activeCount) : text.filtersSheet}
        onClick={() => {
          setDraft(params);
          setCount(total);
          setOpen(true);
        }}
        className={cn(
          "inline-flex h-12 shrink-0 items-center rounded-xl px-3.5 text-sm font-bold ring-1 ring-inset",
          activeCount > 0
            ? "bg-game-gold text-game-night ring-game-gold"
            : "text-game-ink ring-game-chip-line",
        )}
      >
        {text.filtersSheet}
        {activeCount > 0 && (
          <span className="ml-1.5 font-game text-[17px] font-extrabold tabular-nums">
            {activeCount}
          </span>
        )}
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={text.filtersSheet} game>
        <form
          method="get"
          action={`/manager/${leagueId}/catalogue`}
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            startNavigation(() =>
              router.push(`/manager/${leagueId}/catalogue?${catalogueQuery(query, draft)}`),
            );
          }}
          className="px-4 pt-3 pb-6"
        >
          {query && <input type="hidden" name="q" value={query} />}
          {draft.family && <input type="hidden" name="famille" value={draft.family} />}
          {!draft.availableOnly && <input type="hidden" name="libres" value="0" />}
          <button
            type="button"
            onClick={reset}
            className="mb-2 min-h-11 text-sm font-semibold text-game-ink underline underline-offset-2"
          >
            {text.clearFilters}
          </button>
          <Group title={text.sortLabel}>
            {CATALOGUE_SORTS.map((sort) => (
              <Option
                key={sort}
                type="radio"
                name="tri"
                value={sort}
                checked={draft.sort === sort}
                onChange={() => change({ sort })}
              >
                {text.sorts[sort]}
              </Option>
            ))}
          </Group>
          {draft.family && disciplines.length > 0 && (
            <Group title={text.disciplineLabel}>
              <Option
                type="radio"
                name="epreuve"
                value=""
                checked={draft.discipline === null}
                onChange={() => change({ discipline: null })}
              >
                {text.all}
              </Option>
              {disciplines.map((d) => (
                <Option
                  key={d}
                  type="radio"
                  name="epreuve"
                  value={d}
                  checked={draft.discipline === d}
                  onChange={() => change({ discipline: d })}
                >
                  {d}
                </Option>
              ))}
            </Group>
          )}
          <Group title={text.sexLabel}>
            <Option
              type="radio"
              name="sexe"
              value=""
              checked={draft.sex === null}
              onChange={() => change({ sex: null })}
            >
              {text.all}
            </Option>
            {MANAGER_SEXES.map((sex) => (
              <Option
                key={sex}
                type="radio"
                name="sexe"
                value={sex}
                checked={draft.sex === sex}
                onChange={() => change({ sex })}
              >
                {text.sexes[sex]}
              </Option>
            ))}
          </Group>
          <Group title={text.participationLabel}>
            <Option
              type="radio"
              name="participation"
              value=""
              checked={draft.participation === null}
              onChange={() => change({ participation: null })}
            >
              {text.participationFilters.all}
            </Option>
            {PARTICIPATION_FILTERS.map((participation) => (
              <Option
                key={participation}
                type="radio"
                name="participation"
                value={participation}
                checked={draft.participation === participation}
                onChange={() => change({ participation })}
              >
                {text.participationFilters[participation]}
              </Option>
            ))}
          </Group>
          <Group title={text.filters}>
            {showBudget && (
              <Option
                type="checkbox"
                name="budget"
                value="1"
                checked={draft.inBudget}
                onChange={() => change({ inBudget: !draft.inBudget })}
              >
                {text.inBudget}
              </Option>
            )}
            <Option
              type="checkbox"
              value="1"
              checked={draft.availableOnly}
              onChange={() => change({ availableOnly: !draft.availableOnly })}
            >
              {text.availableOnly}
            </Option>
            {showBids && (
              <Option
                type="checkbox"
                name="encheres"
                value="1"
                checked={draft.myBids}
                onChange={() => change({ myBids: !draft.myBids })}
              >
                {text.bidsOnly}
              </Option>
            )}
          </Group>
          <button
            type="submit"
            disabled={navigating}
            className="mt-5 h-[52px] w-full rounded-xl bg-game-action text-base font-bold text-white shadow-[0_3px_0_var(--game-action-shadow)] disabled:opacity-60"
          >
            {text.seeAthletes(count)}
          </button>
        </form>
      </BottomSheet>
    </>
  );
}
