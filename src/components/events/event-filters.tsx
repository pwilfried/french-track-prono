import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { EventFilter } from "@/domain/event-list";
import { segmentSurface, segmentedTrack } from "@/components/ui/view-tabs";
import { cn } from "@/lib/utils";

/**
 * The filters of the « Compétitions » tab as a segmented control with their count (#546, #659).
 * Plain links (`hrefOf`), so the page stays a server component and a filter can be shared.
 * A single filter is no choice (« Toutes » alone for a visitor): nothing shows (#939).
 */
export function EventFilters({
  filters,
  selected,
  counts,
  hrefOf,
  open = false,
}: {
  filters: EventFilter[];
  selected: EventFilter;
  counts: Record<EventFilter, number>;
  hrefOf: (filter: EventFilter) => string;
  /** « Ouvertes » in place of « À faire »: the competition is in none of my leagues (#1842). */
  open?: boolean;
}) {
  if (filters.length < 2) return null;
  return (
    <nav aria-label={messages.events.filtersLabel}>
      <ul
        className={segmentedTrack}
        style={{ gridTemplateColumns: `repeat(${filters.length}, minmax(0, 1fr))` }}
      >
        {filters.map((filter) => {
          const active = filter === selected;
          return (
            <li key={filter}>
              <Link
                href={hrefOf(filter)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-1 text-[13px] font-semibold",
                  segmentSurface(active),
                )}
              >
                {open && filter === "todo"
                  ? messages.events.openFilter
                  : messages.events.filters[filter]}
                <span className="font-game text-base font-extrabold tabular-nums">
                  {counts[filter]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
