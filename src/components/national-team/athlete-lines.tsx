"use client";

import { useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { animalOrHare } from "@/domain/band";
import type { DisciplineFamily } from "@/domain/discipline";
import { cn } from "@/lib/utils";

/** The lines a list shows before « Voir plus ». */
const SHOWN = 8;

export type AthleteLine = {
  athleteId: string;
  name: string;
  family: DisciplineFamily | null | undefined;
  /** Under the name: the places in the finals. */
  detail?: string;
  /** At the end of the line: an event, or points. */
  end?: string | number;
};

const LINE = "flex min-h-[58px] items-center gap-3 px-3.5 py-2";

/** One line: a drawing, a name, what goes under it and at its end. */
function Line({
  drawing,
  name,
  detail,
  end,
  gained,
}: {
  drawing: ReactNode;
  name: string;
  detail?: string;
  end?: string | number;
  gained?: boolean;
}) {
  return (
    <li className={LINE}>
      {drawing}
      <span className="min-w-0 flex-1">
        <b className="block [overflow-wrap:anywhere]">{name}</b>
        {detail && <span className="block text-sm text-game-ink-soft">{detail}</span>}
      </span>
      {typeof end === "number" ? (
        <span
          className={cn(
            "shrink-0 font-game text-[22px] font-black tabular-nums",
            gained ? "text-game-win-text" : "text-game-ink-soft",
          )}
        >
          {end}
          <span className="sr-only"> {messages.format.ptsUnit(end)}</span>
        </span>
      ) : (
        end && <span className="max-w-[40%] text-right text-sm text-game-ink-soft">{end}</span>
      )}
    </li>
  );
}

/**
 * A titled list of athletes of « Ma sélection » (#2344): the points they gave, or their event. A
 * long one is cut, then « Voir plus ». `last`: a line of its own, always shown.
 */
export function AthleteLines({
  title,
  athletes,
  gained = false,
  last,
}: {
  title: string;
  athletes: AthleteLine[];
  /** Points the player won: green. */
  gained?: boolean;
  last?: { drawing: ReactNode; name: string; detail: string; end: number };
}) {
  const [shown, setShown] = useState(SHOWN);
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="font-game text-2xl leading-none font-black uppercase">{title}</h2>
      <ul className="divide-y divide-game-edge overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge">
        {athletes.slice(0, shown).map(({ athleteId, name, family, detail, end }) => (
          <Line
            key={athleteId}
            drawing={<Animal kind={animalOrHare(family)} />}
            name={name}
            detail={detail}
            end={end}
            gained={gained}
          />
        ))}
        {last && <Line {...last} gained={gained} />}
      </ul>
      {athletes.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + SHOWN)}
          className={GAME_OUTLINE_BUTTON}
        >
          {messages.nationalTeam.more}
        </button>
      )}
    </section>
  );
}
