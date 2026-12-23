"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";

import {
  answerReplacementAction,
  cancelReplacementAction,
  inviteReplacementAction,
  type ReplacementFormState,
} from "./replacement-actions";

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
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="league" value={leagueId} />
      <input type="hidden" name="leaving" value={leavingId} />
      <input type="hidden" name="pseudo" value={pseudo} />
      <Refusal state={state} />
      <SubmitButton pendingLabel={text.sending} variant="game">
        {text.send}
      </SubmitButton>
    </form>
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

/** « Prendre l'équipe » or « Refuser », for the invitee only. */
export function AnswerReplacementForm({ invitationId }: { invitationId: string }) {
  const [state, action] = useActionState<ReplacementFormState, FormData>(
    answerReplacementAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="invitation" value={invitationId} />
      <Refusal state={state} />
      <SubmitButton pendingLabel={text.accepting} variant="game" intent="accept">
        {text.accept}
      </SubmitButton>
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
