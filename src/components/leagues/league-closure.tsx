"use client";

import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { closeLeagueAction, reopenLeagueAction, type LeagueFormState } from "@/app/ligues/actions";

const text = messages.leagues.seasons;
const DANGER_OUTLINE = "border-accent-text text-accent-text";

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
  const [state, action] = useActionState<LeagueFormState, FormData>(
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
    <p role="alert" className="text-sm font-semibold text-accent-text">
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
          className={`${buttonVariants({ variant: "outline" })} ${DANGER_OUTLINE} w-full disabled:opacity-50`}
        >
          {label}
        </button>
        {disabledNote && <p className="text-sm text-muted-foreground">{disabledNote}</p>}
      </div>
    );
  }
  return (
    <form
      action={action}
      role="alertdialog"
      aria-label={text.closeTitle(leagueName)}
      className="flex flex-col gap-3 rounded-2xl border border-accent-text p-3.5"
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
        <button
          type="button"
          onClick={() => setAsking(false)}
          className={buttonVariants({ variant: "muted" })}
        >
          {text.cancel}
        </button>
        <SubmitButton pendingLabel={kind === "close" ? text.closing : text.reopening}>
          {kind === "close" ? text.closeSubmit : label}
        </SubmitButton>
      </div>
    </form>
  );
}
