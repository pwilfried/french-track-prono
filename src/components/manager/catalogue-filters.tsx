import Link from "next/link";

import { chipSurface } from "@/components/ui/filter-chips";
import { cn } from "@/lib/utils";

export type FilterChip = { key: string; name: string; href: string; active: boolean };

/**
 * What stays on view over the mercato catalogue (#1087, #2067): the family chips, which say what
 * the team still lacks in each (#1168), and the link that clears the filters. The other filters sit
 * behind the « Filtres » sheet. Plain links, so they work without script; the chips wrap rather
 * than scroll sideways.
 */
export function CatalogueFilters({
  families,
  clear,
}: {
  families: { label: string; chips: FilterChip[] };
  /** Shown while a filter is active. */
  clear: { name: string; href: string } | null;
}) {
  return (
    <div className="flex flex-col gap-1">
      {families.chips.length > 0 && (
        <nav aria-label={families.label}>
          <ul className="flex flex-wrap gap-2">
            {families.chips.map((chip) => (
              <li key={chip.key} className="max-w-full">
                <Link
                  href={chip.href}
                  prefetch={false}
                  aria-current={chip.active ? "page" : undefined}
                  className={cn(chipSurface(chip.active), "max-w-full whitespace-normal py-1")}
                >
                  {chip.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {clear && (
        <Link
          href={clear.href}
          prefetch={false}
          className="inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4"
        >
          {clear.name}
        </Link>
      )}
    </div>
  );
}
