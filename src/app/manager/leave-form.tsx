"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { GAME_DANGER_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { leaveManagerLeagueAction, type LeaveManagerLeagueState } from "./actions";

const text = messages.manager.leave;

/**
 * « Quitter la ligue » (#1983), for a participant who did not create the league, before its
 * mercato: a sheet says what goes and how to come back, with « Quitter la ligue » and « Rester ».
 */
export function LeaveManagerLeagueForm({
  leagueId,
  leagueName,
  isPublic,
}: {
  leagueId: string;
  leagueName: string;
  isPublic: boolean;
}) {
  const [state, form] = useSafeActionState<LeaveManagerLeagueState>(leaveManagerLeagueAction, {});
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
          <p className="text-base">{text.confirm(isPublic)}</p>
          {state.error && (
            <p role="alert" className="text-sm font-semibold text-game-alert-text">
              {messages.errors[state.error]}
            </p>
          )}
          <SubmitButton pendingLabel={text.leaving} variant="game">
            {text.submit}
          </SubmitButton>
          <button type="button" onClick={() => setAsking(false)} className={GAME_OUTLINE_BUTTON}>
            {text.stay}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
