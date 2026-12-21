"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { CLUB_PLAYERS_RANGE, minPlayersEffect } from "@/domain/club-ranking";

import { setClubMinPlayersAction } from "../actions";

const text = messages.adminClubFile;
const step =
  "inline-flex size-12 items-center justify-center rounded-xl border border-border text-2xl font-bold disabled:opacity-40";

/** The minimum of players to be ranked, with its effect shown before it is saved (#1321). */
export function MinPlayersCard({
  saved,
  clubId,
  clubName,
  playersPerClub,
}: {
  saved: number;
  clubId: string;
  clubName: string;
  playersPerClub: [string, number][];
}) {
  const [value, setValue] = useState(saved);
  const [current, setCurrent] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const effect = minPlayersEffect(new Map(playersPerClub), current, value, clubId);
  const unchanged = value === current;

  return (
    <section
      aria-label={text.settingTitle}
      className="flex flex-col gap-2 rounded-card bg-muted p-3.5"
    >
      <p className="text-sm font-semibold text-muted-foreground">{text.settingKicker}</p>
      <h2 className="font-game text-2xl font-black uppercase leading-none">{text.settingTitle}</h2>
      <p className="text-sm">{text.minLabel}</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={text.less}
          disabled={value <= CLUB_PLAYERS_RANGE.min}
          onClick={() => setValue(value - 1)}
          className={step}
        >
          −
        </button>
        <span aria-live="polite" className="min-w-10 text-center font-game text-4xl font-bold">
          {value}
        </span>
        <button
          type="button"
          aria-label={text.more}
          disabled={value >= CLUB_PLAYERS_RANGE.max}
          onClick={() => setValue(value + 1)}
          className={step}
        >
          +
        </button>
        <span className="text-sm text-muted-foreground">
          {text.range(CLUB_PLAYERS_RANGE.min, CLUB_PLAYERS_RANGE.max)}
        </span>
      </div>
      <p className="text-sm">
        {text.effect(value, effect.ranked, effect.total, unchanged ? null : effect.delta)}{" "}
        {effect.focusRanked ? text.staysRanked(clubName) : text.dropsOut(clubName)}
      </p>
      <button
        type="button"
        disabled={unchanged || pending}
        onClick={() =>
          start(async () => {
            const result = await setClubMinPlayersAction(value);
            if (result.error) setError(messages.errors[result.error]);
            else {
              setError(null);
              setCurrent(value);
            }
          })
        }
        className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand font-bold text-brand-foreground disabled:bg-border disabled:text-muted-foreground"
      >
        {pending ? text.pending : unchanged ? text.savedValue(current) : text.save(value)}
      </button>
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {error}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{text.settingNote}</p>
    </section>
  );
}
