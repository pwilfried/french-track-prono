import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import {
  familyNameOf,
  type PickableAthlete,
  type TeamStanding,
} from "@/domain/national-team-picks";
import { cn } from "@/lib/utils";

import { FranceSinglet } from "./france-singlet";

const text = messages.nationalTeam;

const PLACE = "flex min-h-[72px] w-full flex-col items-center gap-1 rounded-lg";
const NAME =
  "block text-center text-xs leading-tight font-bold hyphens-auto [overflow-wrap:anywhere]";
const FATE = "-mt-0.5 block text-center text-xs leading-tight";

/** What the real selection made of a pick (#2343). */
export type PickFate = "selected" | "rare" | "notSelected";

/** The team on the track, one singlet per place; tapping one takes the athlete out. */
export function TeamTrack({
  picks,
  size,
  onRemove,
  fateOf,
  label = text.team,
  children,
}: {
  picks: PickableAthlete[];
  size: number;
  /** Absent once locked: the team is read, no longer changed. */
  onRemove?: (athlete: PickableAthlete) => void;
  /** Once the real selection is known. */
  fateOf?: (athlete: PickableAthlete) => PickFate;
  /** Whose team it is; the player's own by default. */
  label?: string;
  /** Above the singlets, on the track. */
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="-mx-4 bg-game-tartan px-3 py-2 text-white shadow-[inset_0_9px_0_-7.5px_rgb(255_255_255/0.55)]"
    >
      {children}
      <ul className="grid grid-cols-5 gap-x-0.5 gap-y-3 border-y border-white/55 py-4">
        {picks.map((athlete) => {
          const fate = fateOf?.(athlete);
          return (
            <li key={athlete.athleteId}>
              {onRemove ? (
                <button
                  type="button"
                  aria-label={text.removeLabel(athlete.name)}
                  onClick={() => onRemove(athlete)}
                  className={cn(
                    PLACE,
                    "focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
                  )}
                >
                  <FranceSinglet />
                  <span className={NAME}>{familyNameOf(athlete.name)}</span>
                </button>
              ) : (
                <span className={PLACE}>
                  <FranceSinglet
                    empty={fate === "notSelected"}
                    shaded={fate === "notSelected"}
                    gold={fate === "rare"}
                  />
                  <span className={NAME}>
                    <span className="sr-only">{athlete.name}</span>
                    <span aria-hidden="true">{familyNameOf(athlete.name)}</span>
                  </span>
                  {fate === "rare" && <span className={FATE}>{text.announcement.rare}</span>}
                  {fate === "notSelected" && (
                    <span className={FATE}>{text.announcement.notSelected[athlete.gender]}</span>
                  )}
                </span>
              )}
            </li>
          );
        })}
        {Array.from({ length: Math.max(0, size - picks.length) }, (_, i) => (
          <li key={`free-${i}`} aria-hidden="true" className={PLACE}>
            <FranceSinglet empty />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** « 7 / 15, 3 femmes, 4 hommes »; a gender turns green at its minimum. */
export function TeamCount({ standing, size }: { standing: TeamStanding; size: number }) {
  const genders = [
    { n: standing.women, word: text.women(standing.women), reached: standing.missingWomen === 0 },
    { n: standing.men, word: text.men(standing.men), reached: standing.missingMen === 0 },
  ];
  return (
    <p className="grid grid-cols-3 items-baseline">
      <span className="font-game text-[28px] leading-none font-black tabular-nums">
        {text.count(standing.picked, size)}
      </span>{" "}
      {genders.map(({ n, word, reached }, i) => (
        <span key={i} className="text-sm">
          <span
            className={cn(
              "font-game text-2xl leading-none font-black tabular-nums",
              reached && "text-game-win-text",
            )}
          >
            {n}
          </span>{" "}
          {word}{" "}
        </span>
      ))}
    </p>
  );
}
