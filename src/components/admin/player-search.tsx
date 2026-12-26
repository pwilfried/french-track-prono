"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { Lock, Search } from "@/components/game/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { FilterChips } from "@/components/ui/filter-chips";
import { filterChipClass } from "@/components/ui/filter-group";
import { MAX_EMAIL_LENGTH } from "@/domain/auth";
import { isEmailSearch, type PlayerFilter } from "@/domain/player-search";

const text = messages.adminPlayers;

/** Always on screen; the others wait in « Filtres » (four chips at most). */
const CHIPS = ["all", "reported", "blocked"] as const satisfies readonly PlayerFilter[];
const IN_SHEET = ["fresh", "idle", "no_prediction"] as const satisfies readonly PlayerFilter[];

/**
 * The search bar of the back-office « Joueurs » (#1323): one field for a pseudo, searched as it is
 * typed, or a whole e-mail address, searched once on submit as each search is logged and counted.
 */
export function PlayerSearch({
  query,
  filter,
  counts,
  busy,
  shown,
  onQuery,
  onSubmit,
  onFilter,
}: {
  query: string;
  filter: PlayerFilter;
  counts: Record<PlayerFilter, number>;
  busy: boolean;
  /** What the list below shows. */
  shown: string | null;
  onQuery: (query: string) => void;
  onSubmit: () => void;
  onFilter: (filter: PlayerFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const byEmail = isEmailSearch(query);
  const inSheet = IN_SHEET.find((f) => f === filter);
  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-border bg-card px-3.5 focus-within:border-brand">
          <Search className="size-[18px] shrink-0 text-muted-foreground" />
          <span className="sr-only">{text.searchLabel}</span>
          <input
            type="search"
            value={query}
            placeholder={text.searchPlaceholder}
            maxLength={MAX_EMAIL_LENGTH}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-describedby={byEmail ? "player-search-note" : undefined}
            onChange={(event) => onQuery(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-base outline-none"
          />
        </label>
        {byEmail && (
          <>
            <p
              id="player-search-note"
              className="flex items-start gap-2 text-sm text-muted-foreground"
            >
              <Lock className="mt-0.5 size-4 shrink-0" />
              {text.emailNote}
            </p>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-4 font-bold text-brand-foreground disabled:opacity-60 md:self-start"
            >
              {busy ? text.searching : text.search}
            </button>
          </>
        )}
      </form>
      {!byEmail && (
        <div className="flex flex-wrap gap-2">
          <FilterChips
            label={text.filters}
            selected={filter}
            chips={CHIPS.map((id) => ({ id, label: text.filter[id], count: counts[id] }))}
            onSelect={(id) => onFilter(id as PlayerFilter)}
            wrap
          />
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className={filterChipClass(!!inSheet, "px-4")}
          >
            {inSheet ? text.filtersActive(text.filter[inSheet]) : text.filters}
          </button>
          <BottomSheet open={open} onClose={() => setOpen(false)} title={text.filters} game>
            <div className="flex flex-col items-start gap-2">
              {(["all", ...IN_SHEET] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => {
                    setOpen(false);
                    onFilter(id);
                  }}
                  className={filterChipClass(filter === id, "gap-1.5 px-4")}
                >
                  {text.filter[id]}{" "}
                  <span className="font-game text-base tabular-nums">{counts[id]}</span>
                </button>
              ))}
            </div>
          </BottomSheet>
        </div>
      )}
      <p aria-live="polite" className="min-h-5 text-sm font-semibold text-muted-foreground">
        {busy ? text.searching : shown}
      </p>
    </div>
  );
}
