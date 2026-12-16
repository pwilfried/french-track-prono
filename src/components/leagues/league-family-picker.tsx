"use client";

import { useEffect, useState } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import type { Animal as AnimalName } from "@/domain/band";
import { LEAGUE_FAMILIES, type LeagueFamily } from "@/domain/league-families";
import { cn } from "@/lib/utils";

const text = messages.leagues;

/** The animal of each family on its tile; the long distances share the hare, relays too. */
const ANIMAL_OF_FAMILY: Record<LeagueFamily, AnimalName> = {
  sprint: "guepard",
  hurdles: "impala",
  middle: "lievre",
  long: "lievre",
  jumps: "kangourou",
  throws: "ours",
  combined: "renard",
  relay: "lievre",
};

const tile = (pressed: boolean) =>
  cn(
    "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[14px] border-2 text-game-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-game-gold-stroke",
    pressed ? "border-game-pick bg-game-picked" : "border-game-edge bg-game-tile",
  );

/**
 * « Épreuves de la ligue » at league creation (#613, #1617): « Toutes les épreuves » by default,
 * or some families as tiles with their animal (several at once). The form gets `families-mode` and
 * one `family` per tile lit. `onReadyChange` tells whether the league can be created: not while
 * « Toutes les épreuves » is off and no tile is lit.
 */
export function LeagueFamilyPicker({
  defaultFamilies = [],
  onReadyChange,
}: {
  /** Families lit from the start (a form sent back with an error); some: not « Toutes ». */
  defaultFamilies?: LeagueFamily[];
  onReadyChange?: (ready: boolean) => void;
}) {
  const [some, setSome] = useState(defaultFamilies.length > 0);
  const [chosen, setChosen] = useState<LeagueFamily[]>(defaultFamilies);
  const ready = !some || chosen.length > 0;
  useEffect(() => onReadyChange?.(ready), [ready, onReadyChange]);
  const toggle = (family: LeagueFamily) => {
    setSome(true);
    setChosen((current) =>
      current.includes(family) ? current.filter((f) => f !== family) : [...current, family],
    );
  };
  const names = LEAGUE_FAMILIES.filter((f) => chosen.includes(f)).map((f) => text.family[f]);

  return (
    <fieldset className="flex min-w-0 flex-col gap-2.5">
      <legend className="pb-2.5 font-game text-2xl leading-none font-black uppercase">
        {text.familiesTitle}
      </legend>
      <input type="hidden" name="families-mode" value={some ? "some" : "all"} />
      {some &&
        LEAGUE_FAMILIES.filter((f) => chosen.includes(f)).map((family) => (
          <input key={family} type="hidden" name="family" value={family} />
        ))}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          aria-pressed={!some}
          onClick={() => {
            setSome(false);
            setChosen([]);
          }}
          className={cn(tile(!some), "col-span-3 min-h-12 px-3 text-[15px] font-extrabold")}
        >
          {text.allEvents}
        </button>
        {LEAGUE_FAMILIES.map((family) => {
          const pressed = some && chosen.includes(family);
          return (
            <button
              key={family}
              type="button"
              aria-pressed={pressed}
              onClick={() => toggle(family)}
              className={cn(
                tile(pressed),
                "min-h-[84px] min-w-0 flex-col gap-1 px-1 text-[13px] leading-tight font-bold",
              )}
            >
              <Animal kind={ANIMAL_OF_FAMILY[family]} className="size-[34px]" />
              <span className="max-w-full break-words">{text.family[family]}</span>
            </button>
          );
        })}
      </div>
      {!some && <p className="text-sm text-game-ink-soft">{text.allEventsHint}</p>}
      {some && (
        <>
          <p
            aria-live="polite"
            className={
              ready ? "text-sm font-semibold" : "text-sm font-semibold text-game-alert-text"
            }
          >
            {ready ? text.familiesSummary(names) : text.familiesNone}
          </p>
          <p className="text-sm text-game-ink-soft">{text.familiesNote}</p>
        </>
      )}
    </fieldset>
  );
}
