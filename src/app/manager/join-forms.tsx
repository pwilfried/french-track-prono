"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import { Field } from "@/components/account/field";
import { SubmitButton } from "@/components/account/submit-button";

import {
  joinManagerLeagueAction,
  joinPublicManagerLeagueAction,
  type JoinManagerLeagueState,
} from "./actions";

const text = messages.manager;

/** The invite code, typed or brought by the link (#420). */
export function JoinManagerLeagueForm({ initialCode }: { initialCode: string }) {
  const [state, action] = useActionState<JoinManagerLeagueState, FormData>(
    joinManagerLeagueAction,
    { value: initialCode },
  );
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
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
  );
}

/** One tap to join a public league of the list; a full league says so. */
export function JoinPublicManagerLeagueForm({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState<JoinManagerLeagueState, FormData>(
    joinPublicManagerLeagueAction,
    { value: id },
  );
  return (
    <form action={action} className="flex flex-col items-end gap-1">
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
  );
}

/**
 * « Rejoindre une ligue » on the Manager home (#1482): the code and its button on one line, the
 * refusal in clear text under them. Same action and same limit as the page of the invite link.
 */
export function JoinWithCodeForm() {
  const [state, action, pending] = useActionState<JoinManagerLeagueState, FormData>(
    joinManagerLeagueAction,
    { value: "" },
  );
  const errorId = "join-code-error";
  return (
    <form action={action} noValidate className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label htmlFor="home-code" className="sr-only">
          {text.codeLabel}
        </label>
        <input
          id="home-code"
          name="code"
          defaultValue={state.value}
          maxLength={12}
          placeholder={text.joinCodePlaceholder}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? errorId : undefined}
          className="min-h-12 min-w-0 flex-1 rounded-xl bg-game-night px-3 font-game text-xl font-black uppercase placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:normal-case placeholder:text-game-ink-soft ring-2 ring-game-line"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-12 shrink-0 rounded-xl bg-white px-4 font-bold text-game-bib-ink disabled:opacity-70"
        >
          {pending ? text.joinChecking : text.joinCodeSubmit}
        </button>
      </div>
      {state.error && (
        <p id={errorId} role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
    </form>
  );
}
