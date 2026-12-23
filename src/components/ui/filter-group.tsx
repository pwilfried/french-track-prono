import { cn } from "@/lib/utils";

/** A titled group of filter chips, shared by the filter sheets (athletes, mercato catalogue). */
export function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-3.5 first:mt-0">
      <legend className="text-sm font-bold">{title}</legend>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/** The look of a filter chip: gold when on, outlined when off (44 px target). */
export const filterChipClass = (on: boolean, extra?: string) =>
  cn(
    "inline-flex min-h-11 items-center rounded-full text-sm font-bold ring-1 ring-inset",
    on
      ? "bg-game-gold text-game-night ring-game-gold"
      : "bg-transparent text-game-ink ring-game-chip-line",
    extra,
  );
