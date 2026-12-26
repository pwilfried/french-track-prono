import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import type { Bib as BibValue } from "@/domain/bib";
import { cn } from "@/lib/utils";

const text = messages.sanctions;

/** The card of the judge behind the player's bib (#2387, boards/2380); decorative. */
export function RefereeCard({ color, bib }: { color: "yellow" | "red"; bib: BibValue }) {
  return (
    <div aria-hidden="true" className="relative h-[118px] w-[104px] shrink-0">
      <span
        className={cn(
          "absolute left-[34px] top-1 h-[82px] w-[58px] rotate-[9deg] rounded-md",
          color === "red"
            ? "bg-game-action shadow-[0_3px_0_var(--game-action-shadow)]"
            : "bg-game-gold shadow-[0_3px_0_rgb(0_0_0/0.3)]",
        )}
      />
      <Bib
        number={String(bib.number)}
        band={bib.color}
        size="lg"
        className="absolute bottom-0 left-0 h-14 min-w-[78px] text-[32px] font-black"
      />
    </div>
  );
}

/** « Motif donné par l'équipe »: the words of the admin, always plain text; `children` under it. */
export function SanctionReason({ reason, children }: { reason: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl bg-game-tile px-3.5 py-3">
      <p className="text-sm text-game-ink-soft">{text.reasonLabel}</p>
      <p className="mt-0.5 font-bold [overflow-wrap:anywhere]">{reason}</p>
      {children}
    </div>
  );
}
