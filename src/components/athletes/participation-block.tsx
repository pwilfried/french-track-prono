"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { AthleteSeasons } from "@/application/browse-athletes";
import { isRare } from "@/domain/athlete-list";
import { GAMES_BEFORE_CURRENT_SEASON } from "@/domain/manager-price";
import { seasonName } from "@/domain/season";
import { cn } from "@/lib/utils";

const text = messages.athlete;

/**
 * « Sa participation » on the athlete page (#1345, mockup of 19 Dec. 2026): a tab per season (the
 * current one and the two before it, the reference season open), a % per race level with « n sur
 * m » and a bar, then the total of every classed competition and how it is counted.
 */
export function ParticipationTabs({
  participation,
  event,
}: {
  participation: AthleteSeasons;
  /** « 400 m haies hommes »: the event whose programme the competitions are counted on. */
  event: string;
}) {
  const [shown, setShown] = useState(participation.referenceSeason);
  const current =
    participation.seasons.find((s) => s.season === shown) ?? participation.seasons.at(-1)!;
  const note =
    current.season === participation.currentSeason &&
    participation.gamesPlayed < GAMES_BEFORE_CURRENT_SEASON;
  return (
    <div className="flex flex-col gap-3">
      <div
        role="tablist"
        aria-label={text.seasonTabs}
        className="grid grid-cols-3 gap-1 rounded-xl bg-game-inset p-1"
      >
        {participation.seasons.map((s) => {
          const on = s.season === current.season;
          return (
            <button
              key={s.season}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setShown(s.season)}
              className={cn(
                "min-h-11 rounded-lg font-game text-base tabular-nums",
                on
                  ? "bg-game-tab font-extrabold text-game-tab-ink"
                  : "font-semibold text-game-ink-soft",
              )}
            >
              {seasonName(s.season)}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" aria-label={seasonName(current.season)} className="flex flex-col gap-3">
        {note && (
          <p className="text-sm text-game-ink-soft">
            {text.currentNote(participation.gamesPlayed)}
          </p>
        )}
        {current.levels.length === 0 ? (
          <p className="text-sm text-game-ink-soft">{text.seasonEmpty}</p>
        ) : (
          <>
            <ul className="flex flex-col gap-2.5">
              {current.levels.map((l) => (
                <li
                  key={l.level}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1"
                >
                  <span className="text-sm font-semibold">{text.levels[l.level]}</span>
                  <span className="text-right">
                    <span
                      className={cn(
                        "font-game text-lg font-extrabold tabular-nums",
                        isRare(l.rate) && "text-game-copper-text",
                      )}
                    >
                      {l.rate === null ? text.notYet : messages.athleteRow.rate(l.rate)}
                    </span>{" "}
                    <span className="text-xs text-game-ink-soft">
                      {text.ofTotal(l.races, l.scheduled)}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="col-span-2 h-2 overflow-hidden rounded-full bg-game-inset"
                  >
                    <span
                      className="block h-full rounded-full bg-game-bib-blue dark:bg-game-lane"
                      style={{ width: `${l.rate ?? 0}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <div className="border-t border-game-line pt-3">
              <p className="text-sm font-semibold">
                {text.allCompetitions}{" "}
                <span className="font-game text-lg font-extrabold tabular-nums">
                  {current.rate === null ? text.notYet : messages.athleteRow.rate(current.rate)}
                </span>
                <span className="text-game-ink-soft">
                  , {text.races(current.races, current.scheduled)}
                </span>
              </p>
              <p className="mt-1 text-xs text-game-ink-soft">{text.explain(event)}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
