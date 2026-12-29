"use client";

import { messages } from "@/app/messages.fr";
import { Field } from "@/components/account/field";
import { SubmitButton } from "@/components/account/submit-button";
import { JoinWithCodeView } from "@/components/manager/join-with-code";

import {
  joinManagerLeagueAction,
  joinPublicManagerLeagueAction,
  type JoinManagerLeagueState,
} from "./actions";
import { PlayFieldset } from "@/components/sanctions/suspension";
import { useSafeActionState } from "@/lib/use-safe-action-state";

const text = messages.manager;

/** The invite code, typed or brought by the link (#420). */
export function JoinManagerLeagueForm({ initialCode }: { initialCode: string }) {
  const [state, form] = useSafeActionState<JoinManagerLeagueState>(joinManagerLeagueAction, {
    value: initialCode,
  });
  return (
    <PlayFieldset>
      <form {...form} noValidate className="flex flex-col gap-5">
        <Field
          id="code"
          name="code"
          label={text.codeLabel}
          hint={text.codeHint}
          error={state.error ? messages.errors[state.error] : undefined}
          defaultValue={state.value}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="text-center font-game text-2xl font-black uppercase tracking-[0.3em]"
        />
        <SubmitButton pendingLabel={text.joining}>{text.joinSubmit}</SubmitButton>
      </form>
    </PlayFieldset>
  );
}

/** One tap to join a public league of the list; a full league says so. */
export function JoinPublicManagerLeagueForm({ id, name }: { id: string; name: string }) {
  const [state, form] = useSafeActionState<JoinManagerLeagueState>(joinPublicManagerLeagueAction, {
    value: id,
  });
  return (
    <PlayFieldset>
      <form {...form} className="flex flex-col items-end gap-1">
        <input type="hidden" name="league" value={id} />
        <SubmitButton pendingLabel={text.joining} variant="muted">
          <span aria-hidden>{text.join}</span>
          <span className="sr-only">{text.joinLeague(name)}</span>
        </SubmitButton>
        {state.error && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[state.error]}
          </p>
        )}
      </form>
    </PlayFieldset>
  );
}

/** « Rejoindre une ligue » on the Manager home (#1482): same action and same limit as the invite link. */
export function JoinWithCodeForm() {
  const [state, form, pending] = useSafeActionState<JoinManagerLeagueState>(
    joinManagerLeagueAction,
    { value: "" },
  );
  return (
    <PlayFieldset>
      <JoinWithCodeView
        {...form}
        pending={pending}
        error={state.error}
        defaultValue={state.value}
      />
    </PlayFieldset>
  );
}
