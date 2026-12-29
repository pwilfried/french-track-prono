"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { GAME_DANGER_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { closeLeagueAction, reopenLeagueAction, type LeagueFormState } from "@/app/ligues/actions";
import { useSafeActionState } from "@/lib/use-safe-action-state";

const text = messages.leagues.seasons;
const DANGER_OUTLINE = GAME_DANGER_BUTTON;

/**
 * A button of the admin of the league that asks before it acts (#1201): « Clôturer la ligue », or,
 * once closed, « Rouvrir la ligue » / « Relancer pour la saison … ». The confirmation opens in
 * place; `disabledNote` greys the button with the reason (an event in progress).
 */
export function LeagueClosureForm({
  leagueId,
  leagueName,
  kind,
  nextSeason,
  disabledNote,
}: {
  leagueId: string;
  leagueName: string;
  kind: "close" | "reopen" | "relaunch";
  /** The name of the season a relaunch starts (« 2027-28 »). */
  nextSeason?: string;
  disabledNote?: string;
}) {
  const [state, form] = useSafeActionState<LeagueFormState>(
    kind === "close" ? closeLeagueAction : reopenLeagueAction,
    { value: leagueId },
  );
  const [asking, setAsking] = useState(false);
  const label =
    kind === "close"
      ? text.close
      : kind === "reopen"
        ? text.reopen
        : text.relaunch(nextSeason ?? "");
  const confirm =
    kind === "close"
      ? text.closeConfirm
      : kind === "reopen"
        ? text.reopenConfirm
        : text.relaunchConfirm(nextSeason ?? "");
  const error = state.error && (
    <p role="alert" className="text-sm font-semibold text-game-alert-text">
      {messages.errors[state.error]}
    </p>
  );
  if (!asking) {
    return (
      <div className="flex flex-col gap-2">
        {error}
        <button
          type="button"
          disabled={disabledNote !== undefined}
          onClick={() => setAsking(true)}
          className={`${DANGER_OUTLINE} w-full`}
        >
          {label}
        </button>
        {disabledNote && <p className="text-sm text-game-ink-soft">{disabledNote}</p>}
      </div>
    );
  }
  return (
    <form
      {...form}
      role="alertdialog"
      aria-label={text.closeTitle(leagueName)}
      className="flex flex-col gap-3 rounded-2xl border-2 border-game-alert-text bg-game-card p-3.5"
    >
      <input type="hidden" name="leagueId" value={leagueId} />
      <p className="text-sm">
        <strong className="block break-words">
          {kind === "close" ? text.closeTitle(leagueName) : label}
        </strong>
        {confirm}
      </p>
      {error}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setAsking(false)} className={GAME_OUTLINE_BUTTON}>
          {text.cancel}
        </button>
        <SubmitButton
          pendingLabel={kind === "close" ? text.closing : text.reopening}
          variant="game"
        >
          {kind === "close" ? text.closeSubmit : label}
        </SubmitButton>
      </div>
    </form>
  );
}
