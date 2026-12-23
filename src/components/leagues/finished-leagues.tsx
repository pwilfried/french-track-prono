"use client";

import { useState, type ReactNode } from "react";

/** Leagues shown when the group opens, before « Voir plus » (#2045). */
export const FINISHED_PAGE = 5;

/**
 * The finished leagues folded under « Terminées (n) » (#2045): closed by default, 5 leagues when
 * opened, then « Voir plus ». Nothing at all when there is none. Display only.
 */
export function FinishedLeagues({
  title,
  moreLabel,
  items,
}: {
  title: (count: number) => string;
  moreLabel: string;
  items: ReactNode[];
}) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(FINISHED_PAGE);
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 pt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="finished-leagues"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 items-center justify-between border-b border-game-edge pb-1 text-left text-sm font-bold text-game-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
      >
        <span>{title(items.length)}</span>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div id="finished-leagues" className="flex flex-col gap-2">
          <ul className="flex flex-col gap-2">{items.slice(0, shown)}</ul>
          {items.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + FINISHED_PAGE)}
              className="min-h-11 rounded-2xl border-2 border-game-edge-strong px-3 text-sm font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
            >
              {moreLabel}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
