import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { ChevronRight } from "@/components/game/icons";
import { gameNumber } from "@/components/my-predictions/format";
import type { PersonalBestGroup } from "@/domain/personal-best";
import { cn } from "@/lib/utils";

import { pbDay, pbHref } from "./format";

const text = messages.personalBests;

/** Families shown at once; the others wait behind one button (« Penser joueur », rule 8). */
export const FAMILIES_SHOWN = 3;

function FamilyCard({ group }: { group: PersonalBestGroup }) {
  const id = `pb-${group.key}`;
  const name = group.key === "other" ? text.otherFamily : messages.band.families[group.key];
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col overflow-hidden rounded-card bg-game-card ring-1 ring-game-line"
    >
      <div className="flex items-center gap-3 border-b border-game-inset px-4 py-3">
        <Animal
          kind={group.key === "other" ? "lievre" : group.key}
          className="size-10 rounded-full bg-game-cream"
        />
        <h2 id={id} className="font-game text-xl leading-none font-black uppercase">
          {name}
        </h2>
      </div>
      <ul className="flex flex-col divide-y divide-game-inset">
        {group.bests.map((b) => (
          <li key={b.discipline}>
            <Link
              href={pbHref(b.discipline)}
              aria-label={`${text.row(b.discipline, b.points)}${b.isNew ? `, ${text.newLabel}` : ""}`}
              className="flex min-h-14 items-center gap-3 px-4 py-2 focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none focus-visible:ring-inset"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-bold [overflow-wrap:anywhere]">{b.discipline}</span>
                <span className="text-sm text-game-ink-soft [overflow-wrap:anywhere]">
                  {text.where(b.final.place, pbDay(b.final.startsAt))}
                </span>
              </span>
              {b.isNew && (
                <span
                  aria-hidden="true"
                  className="shrink-0 rounded-md bg-game-gold px-2 py-0.5 font-game text-sm font-black text-game-night uppercase"
                >
                  {text.isNew}
                </span>
              )}
              <span
                aria-hidden="true"
                className={cn(gameNumber, "shrink-0 text-3xl font-black text-game-gold-text")}
              >
                {b.points}
              </span>
              <ChevronRight className="size-5 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * « Mes PB » (#1828): the PBs by family of the band, each with its animal; the first families at
 * once, the others behind one button. Before the first final, one card and the way to predict.
 */
export function PersonalBestList({
  groups,
  predictHref = "/competitions",
}: {
  groups: PersonalBestGroup[];
  predictHref?: string;
}) {
  if (groups.length === 0)
    return (
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-4 rounded-card bg-game-card p-4 ring-1 ring-game-line">
          <Animal kind="guepard" className="size-12" />
          <span className="min-w-0">{text.empty}</span>
        </p>
        <Link
          href={predictHref}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-game-action px-4 font-game text-xl font-black text-white uppercase shadow-[0_4px_0_var(--game-action-shadow)] focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          {text.predict}
        </Link>
      </div>
    );
  const shown = groups.slice(0, FAMILIES_SHOWN);
  const rest = groups.slice(FAMILIES_SHOWN);
  return (
    <div className="flex flex-col gap-4">
      {shown.map((g) => (
        <FamilyCard key={g.key} group={g} />
      ))}
      {rest.length > 0 && (
        <details className="group flex flex-col gap-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center rounded-xl border border-game-edge-strong px-4 font-bold group-open:hidden [&::-webkit-details-marker]:hidden">
            {text.moreFamilies(rest.length)}
          </summary>
          <div className="flex flex-col gap-4">
            {rest.map((g) => (
              <FamilyCard key={g.key} group={g} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
