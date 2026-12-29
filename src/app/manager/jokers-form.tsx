"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { JokerChoicePicker } from "@/components/leagues/joker-choice";
import { excessCards, handAtFirst, missingAtFirst } from "@/domain/league-joker-choice";
import type { JokerValues } from "@/domain/joker-values";
import type { ManagerJoker } from "@/domain/manager-jokers";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { changeManagerLeagueJokersAction, type ManagerJokersFormState } from "./actions";

/**
 * « Changer les jokers » of a Manager league (#2212): the creator picks the 5 cards again, until
 * the mercato opens; the button tells how many cards are missing (a league made before has 8).
 */
export function ChangeManagerJokersForm({
  leagueId,
  current,
  available,
  fresh = [],
  jokerValues,
}: {
  leagueId: string;
  current: readonly ManagerJoker[];
  available: readonly ManagerJoker[];
  /** The jokers turned on recently, or offered to swap a card: « Nouveau ». */
  fresh?: readonly ManagerJoker[];
  /** The values in force (#2377). */
  jokerValues: JokerValues;
}) {
  const [state, form] = useSafeActionState<ManagerJokersFormState>(
    changeManagerLeagueJokersAction,
    { leagueId },
  );
  const [missing, setMissing] = useState(() => missingAtFirst(current, available));
  const [excess, setExcess] = useState(() => excessCards(handAtFirst(current, available)));
  return (
    <form {...form} className="flex flex-col gap-4">
      <JokerChoicePicker
        key={state.jokers?.join() ?? ""}
        game="manager"
        available={available}
        fresh={fresh}
        values={jokerValues}
        initial={state.jokers ?? current}
        onMissingChange={(m, e) => {
          setMissing(m);
          setExcess(e);
        }}
        note={messages.managerJokers.edit.note}
      />
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      {available.length > 0 && (
        <SubmitButton
          variant="game"
          pendingLabel={messages.leagueJokers.edit.saving}
          disabled={missing > 0 || excess > 0}
          className="min-h-14 w-full rounded-2xl text-[17px]"
        >
          {excess > 0
            ? messages.leagueJokers.choose.excess(excess)
            : missing > 0
              ? messages.leagueJokers.choose.missing(missing)
              : messages.leagueJokers.edit.save}
        </SubmitButton>
      )}
    </form>
  );
}
