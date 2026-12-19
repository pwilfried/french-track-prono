import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";

const text = messages.athletes;

/**
 * Nobody matches in the Athletes view (#1345): two animals of the band, why, and the way out
 * (clear the search, remove the filters), never a dead end.
 */
export function AthletesEmpty({
  query,
  clearSearchHref,
  removeFiltersHref,
}: {
  query: string;
  clearSearchHref: string;
  /** Null when no filter is on. */
  removeFiltersHref: string | null;
}) {
  return (
    <section className="mx-4 mt-3 flex flex-col items-center gap-2 rounded-2xl bg-game-card px-5 py-6 text-center ring-1 ring-game-edge">
      <div className="flex gap-1.5">
        <Animal kind="lievre" className="size-11" />
        <Animal kind="ours" className="size-11" />
      </div>
      <h2 className="font-game text-2xl leading-none font-black uppercase">
        {query ? text.emptyTitle : text.emptyNoQueryTitle}
      </h2>
      <p className="text-sm text-game-ink-soft">{text.empty(query, removeFiltersHref !== null)}</p>
      <div className="mt-2 flex w-full flex-col gap-2">
        {query && (
          <Link
            href={clearSearchHref}
            className="flex min-h-12 items-center justify-center rounded-xl bg-game-action font-bold text-white shadow-[0_3px_0_var(--game-action-shadow)]"
          >
            {text.clearSearch}
          </Link>
        )}
        {removeFiltersHref && (
          <Link
            href={removeFiltersHref}
            className="flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-bold text-game-ink ring-1 ring-game-chip-line ring-inset"
          >
            {text.removeFilters}
          </Link>
        )}
      </div>
    </section>
  );
}
