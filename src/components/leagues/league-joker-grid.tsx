"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { JokerCard } from "@/components/game/joker-card";
import { JOKER_ARTS, type JokerArtKind } from "@/components/game/joker-art";
import type { JokerValues } from "@/domain/joker-values";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";

const text = messages.leagues.jokersTab;
const names = messages.leagueJokers;

/** The drawing of each joker (docs/DESIGN.md, game direction): each of the nine has one. */
export function jokerArt(joker: PredictionJoker): JokerArtKind {
  return JOKER_ARTS[PREDICTION_JOKERS.indexOf(joker)];
}

/**
 * The jokers of a league as cards (#1447), three a row: touching one shows its whole rule in the
 * box under the grid, with where it is played. A card played already stays hatched.
 */
export function LeagueJokerGrid({
  jokers,
  values,
}: {
  jokers: readonly { joker: PredictionJoker; played: boolean }[];
  /** The joker values in force (#1311). */
  values: JokerValues;
}) {
  const [selected, setSelected] = useState<PredictionJoker | null>(
    jokers.find((j) => !j.played)?.joker ?? null,
  );
  if (jokers.length === 0) {
    return <p className="rounded-2xl bg-game-card p-4 text-sm text-game-ink-soft">{text.none}</p>;
  }
  const left = jokers.filter((j) => !j.played).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-game-ink-soft">{text.intro(left)}</p>
      <ul aria-label={text.gridLabel} className="grid grid-cols-3 gap-3">
        {jokers.map(({ joker, played }, i) => (
          <li key={joker} className="flex">
            <JokerCard
              name={names.name[joker]}
              number={i + 1}
              total={jokers.length}
              art={jokerArt(joker)}
              played={played}
              selected={selected === joker}
              onSelect={() => setSelected(joker)}
              className="min-w-0 flex-1"
            />
          </li>
        ))}
      </ul>
      {selected && (
        <div
          aria-live="polite"
          className="flex flex-col gap-1.5 rounded-2xl border border-game-gold-stroke/60 bg-game-card p-4"
        >
          <p className="font-game text-xl font-black text-game-gold-text uppercase">
            {names.name[selected]}
          </p>
          <p>{names.explain(values)[selected]}</p>
          <p className="text-sm text-game-ink-soft">{text.where}</p>
        </div>
      )}
    </div>
  );
}
