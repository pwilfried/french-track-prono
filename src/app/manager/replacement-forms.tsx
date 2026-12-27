"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";

import {
  answerReplacementAction,
  cancelReplacementAction,
  inviteReplacementAction,
  keepTeamAction,
  type ReplacementFormState,
} from "./replacement-actions";
import { PlayFieldset } from "@/components/sanctions/suspension";

const text = messages.manager.replace;

function Refusal({ state }: { state: ReplacementFormState }) {
  return state.error ? (
    <p role="alert" className="text-sm font-semibold text-game-alert-text">
      {messages.errors[state.error]}
    </p>
  ) : null;
}

/** « Envoyer l'invitation » (#1984): the error shows right above the button. */
export function InviteReplacementForm({
  leagueId,
  leavingId,
  pseudo,
}: {
  leagueId: string;
  leavingId: string;
  pseudo: string;
}) {
  const [state, action] = useActionState<ReplacementFormState, FormData>(
    inviteReplacementAction,
    {},
  );
  return (
    <PlayFieldset>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="league" value={leagueId} />
        <input type="hidden" name="leaving" value={leavingId} />
        <input type="hidden" name="pseudo" value={pseudo} />
        <Refusal state={state} />
        <SubmitButton pendingLabel={text.sending} variant="game">
          {text.send}
        </SubmitButton>
      </form>
    </PlayFieldset>
  );
}

/** « Annuler l'invitation »: the player who goes keeps playing either way. */
export function CancelReplacementForm({
  leagueId,
  leavingId,
  invitationId,
}: {
  leagueId: string;
  leavingId: string;
  invitationId: string;
}) {
  const [state, action] = useActionState<ReplacementFormState, FormData>(
    cancelReplacementAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="league" value={leagueId} />
      <input type="hidden" name="leaving" value={leavingId} />
      <input type="hidden" name="invitation" value={invitationId} />
      <Refusal state={state} />
      <SubmitButton
        pendingLabel={text.cancelling}
        variant="outline"
        className={GAME_OUTLINE_BUTTON}
      >
        {text.cancel}
      </SubmitButton>
    </form>
  );
}

/** « Garder mon équipe »: one tap, then the confirmation in its place (#2263). */
export function KeepTeamForm({ invitationId, label }: { invitationId: string; label: string }) {
  const [state, action] = useActionState<ReplacementFormState, FormData>(keepTeamAction, {});
  if (state.kept) {
    return (
      <p role="status" className="text-sm font-semibold">
        {text.kept}
      </p>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="invitation" value={invitationId} />
      <Refusal state={state} />
      <SubmitButton pendingLabel={text.keeping} ariaLabel={label}>
        {text.keep}
      </SubmitButton>
    </form>
  );
}

/**
 * « Prendre l'équipe » or « Refuser », for the invitee only. While the player replaced may still
 * refuse (#2263), « Refuser » alone.
 */
export function AnswerReplacementForm({
  invitationId,
  canTake = true,
}: {
  invitationId: string;
  canTake?: boolean;
}) {
  const [state, action] = useActionState<ReplacementFormState, FormData>(
    answerReplacementAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="invitation" value={invitationId} />
      <Refusal state={state} />
      {canTake && (
        <PlayFieldset>
          <SubmitButton pendingLabel={text.accepting} variant="game" intent="accept">
            {text.accept}
          </SubmitButton>
        </PlayFieldset>
      )}
      <SubmitButton
        pendingLabel={text.refusing}
        variant="outline"
        className={GAME_OUTLINE_BUTTON}
        intent="refuse"
      >
        {text.refuse}
      </SubmitButton>
    </form>
  );
}
