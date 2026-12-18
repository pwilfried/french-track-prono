"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { Check } from "@/components/game/icons";
import type { ErrorCode } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import {
  SUGGESTION_KINDS,
  SUGGESTION_PAGE_MAX,
  SUGGESTION_TEXT_MAX,
  SUGGESTION_TEXT_MIN,
} from "@/domain/suggestion";

const text = messages.suggestions;

export type SuggestionFormState = {
  error?: ErrorCode;
  sent?: boolean;
  /** What the player typed, given back with an error so that nothing is lost. */
  values?: { kind: string; text: string; page: string };
};

export type SuggestionFormProps = {
  /** Sends the suggestion (a server action). */
  send: (state: SuggestionFormState, data: FormData) => Promise<SuggestionFormState>;
  /** The page the player came from, filled in for them. */
  initialPage: string;
  /** How many suggestions the player already sent. */
  mineCount: number;
  /** Five sent today: the form says so and cannot be sent. */
  limitReached: boolean;
  /** The state shown first (stories). */
  initialState?: SuggestionFormState;
};

/**
 * « Une idée pour l'app ? » (#1349): the kind, the message (10 to 1 000 characters), the page
 * concerned; then « Merci ! ». « Envoyer une autre idée » starts a fresh form.
 */
export function SuggestionForm(props: SuggestionFormProps) {
  const [round, setRound] = useState(0);
  return (
    <Form
      key={round}
      {...props}
      initialState={round === 0 ? props.initialState : undefined}
      another={() => setRound((r) => r + 1)}
    />
  );
}

function Form({
  send,
  initialPage,
  mineCount,
  limitReached,
  initialState = {},
  another,
}: SuggestionFormProps & { another: () => void }) {
  const [state, action] = useActionState(send, initialState);
  const values = state.values ?? { kind: SUGGESTION_KINDS[0], text: "", page: initialPage };
  const [length, setLength] = useState(values.text.length);

  if (state.sent) return <Thanks another={another} />;

  const blocked = limitReached || state.error === "SUGGESTION_LIMIT";
  return (
    <form action={action} className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-bold">{text.kindLegend}</legend>
        <div className="grid grid-cols-3 gap-2">
          {SUGGESTION_KINDS.map((kind, i) => (
            <label
              key={kind}
              className="flex min-h-12 cursor-pointer items-center justify-center rounded-2xl border-2 border-border bg-card px-2 text-center text-sm font-bold has-[:checked]:border-secondary has-[:checked]:bg-secondary has-[:checked]:text-nuit has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name="kind"
                value={kind}
                defaultChecked={values.kind === kind || (i === 0 && !state.values)}
                className="sr-only"
              />
              {text.kind[kind]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="suggestion-text" className="font-bold">
          {text.message}
        </label>
        <textarea
          id="suggestion-text"
          name="text"
          rows={6}
          required
          minLength={SUGGESTION_TEXT_MIN}
          maxLength={SUGGESTION_TEXT_MAX}
          placeholder={text.placeholder}
          defaultValue={values.text}
          aria-describedby="suggestion-note suggestion-counter"
          onChange={(event) => setLength(event.target.value.length)}
          className="w-full rounded-2xl border-2 border-border bg-card px-3.5 py-3 text-base focus-visible:border-ring focus-visible:outline-none"
        />
        <div className="flex items-start justify-between gap-3 text-sm">
          <p id="suggestion-note" className="text-muted-foreground">
            {text.noPersonalData}
          </p>
          <p
            id="suggestion-counter"
            aria-label={text.counterLabel(SUGGESTION_TEXT_MAX - length)}
            className="shrink-0 font-mono tabular-nums text-muted-foreground"
          >
            {text.counter(length, SUGGESTION_TEXT_MAX)}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="suggestion-page" className="font-bold">
          {text.page}
        </label>
        <input
          id="suggestion-page"
          name="page"
          defaultValue={values.page}
          maxLength={SUGGESTION_PAGE_MAX}
          aria-describedby="suggestion-page-hint"
          className="min-h-12 w-full rounded-2xl border-2 border-border bg-card px-3.5 text-base focus-visible:border-ring focus-visible:outline-none"
        />
        <p id="suggestion-page-hint" className="text-sm text-muted-foreground">
          {text.pageHint}
        </p>
      </div>

      {(blocked || state.error) && (
        <p
          role="alert"
          className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
        >
          {blocked ? text.limitReached : messages.errors[state.error!]}
        </p>
      )}

      <SubmitButton pendingLabel={text.sending} disabled={blocked}>
        {text.send}
      </SubmitButton>
      <Link
        href="/profil/suggestions"
        className="inline-flex min-h-11 items-center justify-center font-semibold text-primary underline underline-offset-4"
      >
        {text.mine(mineCount)}
      </Link>
    </form>
  );
}

/** « Merci ! », where the player is, with the way to follow the idea. */
function Thanks({ another }: { another: () => void }) {
  return (
    <section
      role="status"
      aria-labelledby="suggestion-thanks"
      className="flex flex-col items-center gap-3 rounded-card border border-border bg-card px-4 py-8 text-center"
    >
      <Check aria-hidden="true" className="size-14 text-primary" />
      <h2
        id="suggestion-thanks"
        className="font-display text-3xl font-extrabold uppercase leading-none"
      >
        {text.thanks.title}
      </h2>
      <p className="text-muted-foreground">{text.thanks.text}</p>
      <Link
        href="/profil/suggestions"
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full border-2 border-border bg-background px-6 font-bold"
      >
        {text.thanks.see}
      </Link>
      <button
        type="button"
        onClick={another}
        className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
      >
        {text.thanks.another}
      </button>
    </section>
  );
}
