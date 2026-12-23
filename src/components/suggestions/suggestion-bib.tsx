import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { SuggestionKind } from "@/domain/suggestion";
import { cn } from "@/lib/utils";

/** The band of the bib tells the kind: gold for an idea, red for a bug, blue for the rest (#2097). */
export const KIND_BAND: Record<SuggestionKind, string> = {
  idea: "bg-game-gold text-game-night",
  bug: "bg-game-action text-white",
  other: "bg-game-bib-blue text-white",
};

const PIN =
  "absolute size-[9px] rounded-full bg-game-chip-line ring-2 ring-inset ring-game-bib-line";

/**
 * A message written on a bib (#2097): a coloured band with the kind, white paper, a pin in each
 * corner. `children` is the paper: the text, or the field the player types in.
 */
export function SuggestionBib({
  kind,
  band,
  children,
  className,
}: {
  kind: SuggestionKind;
  /** What the band holds; the kind's name by default. */
  band?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[14px] bg-white text-game-bib-ink shadow-[0_0_0_1px_var(--game-bib-line),0_6px_0_rgb(0_0_0/0.2)]",
        className,
      )}
    >
      <div
        data-kind={kind}
        className={cn(
          "flex h-[46px] items-center justify-center font-game text-2xl leading-none font-black uppercase",
          KIND_BAND[kind],
        )}
      >
        {band ?? messages.suggestions.kind[kind]}
      </div>
      {children}
      <span aria-hidden="true" className={cn(PIN, "top-2 left-2.5")} />
      <span aria-hidden="true" className={cn(PIN, "top-2 right-2.5")} />
      <span aria-hidden="true" className={cn(PIN, "bottom-2 left-2.5")} />
      <span aria-hidden="true" className={cn(PIN, "right-2.5 bottom-2")} />
    </div>
  );
}
