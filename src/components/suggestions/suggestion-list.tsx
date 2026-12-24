"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { MySuggestion } from "@/application/suggestions";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { Bulb } from "@/components/game/icons";

import { KIND_BAND } from "./suggestion-bib";
import { SuggestionTrack } from "./suggestion-track";
import { cn } from "@/lib/utils";

const text = messages.suggestions;
/** A list is cut after this many, then « Voir plus » (no endless scroll). */
export const SUGGESTIONS_PAGE = 10;

/**
 * « Mes suggestions » (#1349, #2097): « Proposer une idée » on top, then one card per suggestion
 * (kind, date, text, its track, the team's reply). `suggestions: null`: they could not be read.
 */
export function SuggestionList({
  suggestions,
  remainingToday,
}: {
  suggestions: MySuggestion[] | null;
  remainingToday: number;
}) {
  const [shown, setShown] = useState(SUGGESTIONS_PAGE);
  if (suggestions === null) {
    return (
      <p
        role="alert"
        className="rounded-card bg-game-card p-4 font-semibold ring-2 ring-game-alert-text"
      >
        {text.list.unavailable}
      </p>
    );
  }
  if (suggestions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-card bg-game-card px-4 py-8 text-center ring-1 ring-game-edge">
        <Bulb aria-hidden="true" className="size-12 text-game-ink-soft" />
        <p className="text-game-ink-soft">{text.list.empty}</p>
        <Link href="/profil/idee" className={GAME_ACTION_BUTTON}>
          {text.list.propose}
        </Link>
      </div>
    );
  }
  return (
    <>
      <p className="text-sm text-game-ink-soft">
        {text.list.summary(suggestions.length, remainingToday)}
      </p>
      <Link href="/profil/idee" className={GAME_ACTION_BUTTON}>
        {text.list.propose}
      </Link>
      <ul className="flex flex-col gap-3">
        {suggestions.slice(0, shown).map((s) => (
          <li
            key={s.id}
            className="flex flex-col gap-3 rounded-card bg-game-card p-4 ring-1 ring-game-edge"
          >
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "rounded-md px-2.5 py-1 font-game text-lg leading-none font-black uppercase",
                  KIND_BAND[s.kind],
                )}
              >
                {text.kind[s.kind]}
              </span>
              <span className="text-sm text-game-ink-soft">{text.list.sentOn(s.createdAt)}</span>
            </div>
            {/* Plain text, as typed: line breaks kept, nothing turned into a link. */}
            <p className="break-words whitespace-pre-line text-game-ink">{s.text}</p>
            <SuggestionTrack status={s.status} />
            {s.reply && (
              <div className="border-t border-game-edge pt-3">
                <p className="text-sm text-game-ink-soft">{text.list.reply}</p>
                <p className="break-words whitespace-pre-line text-game-ink">{s.reply}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
      {shown < suggestions.length && (
        <button
          type="button"
          onClick={() => setShown((n) => n + SUGGESTIONS_PAGE)}
          className={GAME_OUTLINE_BUTTON}
        >
          {text.list.more}
        </button>
      )}
    </>
  );
}
