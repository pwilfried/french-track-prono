"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { FILTER_ANIMALS, MAX_ATHLETE_QUERY } from "@/domain/athlete-list";
import { animalOrHare } from "@/domain/band";
import {
  findPickable,
  type PickableAthlete,
  type PickableSearch,
  type PickChange,
  type TeamStanding,
} from "@/domain/national-team-picks";
import { cn } from "@/lib/utils";

const text = messages.nationalTeam;

/** Athletes shown at first, and added by « Voir plus ». */
const SHOWN = 8;
const EVERYONE: PickableSearch = { query: "", animal: null, gender: null };
const GENDERS = [null, "F", "M"] as const;
const FIELD =
  "min-h-12 w-full rounded-xl border-2 border-game-edge-strong bg-game-card px-3 text-base text-game-ink placeholder:text-game-ink-soft focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none";
const BUTTON =
  "min-h-11 min-w-[84px] shrink-0 rounded-xl border-2 px-3 text-sm font-bold focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none";

/** The French athletes, searched and filtered on screen: each is picked or taken out in a tap. */
export function AthletePicker({
  athletes,
  picks,
  closed,
  onChange,
}: {
  athletes: PickableAthlete[];
  picks: PickableAthlete[];
  /** The genders that take nobody else. */
  closed: TeamStanding["closed"];
  onChange: (change: PickChange) => void;
}) {
  const [search, setSearch] = useState(EVERYONE);
  const [shown, setShown] = useState(SHOWN);
  const found = findPickable(athletes, search);
  const picked = new Set(picks.map((p) => p.athleteId));
  const look = (next: Partial<PickableSearch>) => {
    setSearch((s) => ({ ...s, ...next }));
    setShown(SHOWN);
  };
  return (
    <section aria-labelledby="pickable" className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="pickable" className="font-game text-2xl leading-none font-black uppercase">
          {text.athletes}
        </h2>
        <p role="status" className="shrink-0 text-sm">
          {text.athletesCount(found.length)}
        </p>
      </div>
      <input
        type="search"
        value={search.query}
        maxLength={MAX_ATHLETE_QUERY}
        onChange={(event) => look({ query: event.target.value })}
        aria-label={text.search}
        placeholder={text.search}
        autoComplete="off"
        className={FIELD}
      />
      <select
        aria-label={text.family}
        value={search.animal ?? ""}
        onChange={(event) =>
          look({ animal: FILTER_ANIMALS.find((a) => a === event.target.value) ?? null })
        }
        className={FIELD}
      >
        <option value="">{text.everyFamily}</option>
        {FILTER_ANIMALS.map((animal) => (
          <option key={animal} value={animal}>
            {messages.band.families[animal]}
          </option>
        ))}
      </select>
      <div role="group" aria-label={text.gender} className="grid grid-cols-3 gap-2">
        {GENDERS.map((gender) => (
          <button
            key={gender ?? "all"}
            type="button"
            aria-pressed={search.gender === gender}
            onClick={() => look({ gender })}
            className={cn(
              "min-h-11 rounded-xl border-2 px-1 text-sm font-bold focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
              search.gender === gender
                ? "border-game-tab bg-game-tab text-game-tab-ink"
                : "border-game-edge-strong text-game-ink",
            )}
          >
            {text.genders[gender ?? "all"]}
          </button>
        ))}
      </div>
      {found.length === 0 ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-game-ink-soft">{text.noAthlete}</p>
          <button type="button" onClick={() => look(EVERYONE)} className={GAME_OUTLINE_BUTTON}>
            {text.clear}
          </button>
        </div>
      ) : (
        <ul
          aria-labelledby="pickable"
          className="divide-y divide-game-edge overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge"
        >
          {found.slice(0, shown).map((athlete) => {
            const on = picked.has(athlete.athleteId);
            const off = !on && closed[athlete.gender];
            return (
              <li
                key={athlete.athleteId}
                className={cn("flex items-center gap-3 px-3.5 py-2.5", on && "bg-game-nav")}
              >
                <span className={cn("flex min-w-0 flex-1 items-center gap-3", off && "opacity-55")}>
                  <Animal kind={animalOrHare(athlete.disciplines[0]?.family)} />
                  <span className="min-w-0">
                    <span className="block font-bold break-words">{athlete.name}</span>
                    {athlete.disciplines.length > 0 && (
                      <span className="block text-sm break-words text-game-ink-soft">
                        {athlete.disciplines.map((d) => d.name).join(", ")}
                      </span>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={off}
                  aria-label={on ? text.removeLabel(athlete.name) : text.pickLabel(athlete.name)}
                  onClick={() => onChange({ athlete, picked: !on })}
                  className={cn(
                    BUTTON,
                    on
                      ? "border-game-edge-strong text-game-ink"
                      : "border-game-pick bg-game-pick text-white disabled:opacity-55 dark:text-game-night",
                  )}
                >
                  {on ? text.remove : text.pick}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {found.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + SHOWN)}
          className={GAME_OUTLINE_BUTTON}
        >
          {text.more}
        </button>
      )}
    </section>
  );
}
