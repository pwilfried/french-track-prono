"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import type { JokerGame } from "@/domain/league-jokers";

import { setJokerActiveAction } from "./actions";

const text = messages.leagueJokers;

/** Takes a joker out of the cards to choose from. Once done, its page says it is off. */
export function RemoveJoker({
  game,
  joker,
  name,
}: {
  game: JokerGame;
  joker: string;
  name: string;
}) {
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () =>
            setError((await setJokerActiveAction(game, joker, false)).error ?? null),
          )
        }
        className={GAME_OUTLINE_BUTTON}
      >
        {pending ? text.adminSaving : text.adminTurnOff(name)}
      </button>
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[error]}
        </p>
      )}
    </>
  );
}
