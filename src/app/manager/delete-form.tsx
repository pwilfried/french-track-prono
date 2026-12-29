"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { GAME_DANGER_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { deleteManagerLeagueAction, type DeleteManagerLeagueState } from "./actions";

const text = messages.manager.remove;

/**
 * « Supprimer la ligue » (#1985), for the creator, before the mercato: a sheet says who is told
 * and that it is final, with « Supprimer la ligue » and « Garder la ligue ».
 */
export function DeleteManagerLeagueForm({
  leagueId,
  leagueName,
  others,
}: {
  leagueId: string;
  leagueName: string;
  /** The participants other than the creator, who are told. */
  others: number;
}) {
  const [state, form] = useSafeActionState<DeleteManagerLeagueState>(deleteManagerLeagueAction, {});
  const [asking, setAsking] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-game-ink-soft">{text.hint}</p>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className={`${GAME_DANGER_BUTTON} w-full`}
      >
        {text.button}
      </button>
      <BottomSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={text.title(leagueName)}
        game
      >
        <form {...form} className="flex flex-col gap-3">
          <input type="hidden" name="league" value={leagueId} />
          <p className="text-base">{text.confirm(others)}</p>
          {state.error && (
            <p role="alert" className="text-sm font-semibold text-game-alert-text">
              {messages.errors[state.error]}
            </p>
          )}
          <SubmitButton pendingLabel={text.deleting} variant="game">
            {text.submit}
          </SubmitButton>
          <button type="button" onClick={() => setAsking(false)} className={GAME_OUTLINE_BUTTON}>
            {text.keep}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
