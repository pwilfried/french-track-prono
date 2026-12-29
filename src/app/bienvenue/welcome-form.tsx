"use client";

import { useState } from "react";

import { BibPicker } from "@/components/account/bib-picker";
import { Field } from "@/components/account/field";
import { SubmitButton } from "@/components/account/submit-button";
import { TermsLabel } from "@/components/account/terms-label";
import type { Outfit } from "@/domain/outfit";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { messages } from "../messages.fr";
import { createProfileAction, type WelcomeState } from "./actions";

const BOX_CARD =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-card border border-border bg-card p-4";

export function WelcomeForm({
  next,
  outfit,
}: {
  next: string;
  /** Drawn at random by the page, so that the newcomer may keep it as is. */
  outfit: Outfit;
}) {
  const [state, form] = useSafeActionState<WelcomeState>(createProfileAction, {
    pseudo: "",
    bibNumber: String(outfit.number),
    bibColor: outfit.color,
    pattern: outfit.pattern,
    patternColor: outfit.patternColor,
    ageConfirmed: false,
    termsAccepted: false,
  });
  // Both boxes are needed to play: the button waits for them (the server checks again).
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const error = state.error;
  const text = error ? messages.errors[error] : undefined;
  const pseudoError =
    error === "PSEUDO_INVALID" || error === "PSEUDO_TAKEN" || error === "PSEUDO_BANNED"
      ? text
      : undefined;
  const bibNumberError = error === "BIB_NUMBER_INVALID" ? text : undefined;
  const bibColorError = error === "BIB_COLOR_INVALID" ? text : undefined;
  const ageError = error === "AGE_NOT_CONFIRMED" ? text : undefined;
  const termsError = error === "TERMS_NOT_ACCEPTED" ? text : undefined;
  const fieldError = pseudoError || bibNumberError || bibColorError || ageError || termsError;
  const generalError = text && !fieldError ? text : undefined;

  return (
    <form {...form} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <Field
        id="pseudo"
        name="pseudo"
        label={messages.welcome.pseudoLabel}
        hint={messages.welcome.pseudoHint}
        error={pseudoError}
        defaultValue={state.pseudo}
        autoComplete="nickname"
        maxLength={40}
      />

      <BibPicker
        drawn={outfit}
        number={state.bibNumber}
        numberError={bibNumberError}
        colorError={bibColorError}
      />

      {generalError ? (
        <p role="alert" className="rounded-card bg-muted p-4 font-semibold">
          {generalError}
        </p>
      ) : null}

      {/* Right above the button: the two boxes to tick before playing, each card a label. */}
      <div className="flex flex-col gap-1">
        <label className={BOX_CARD}>
          <input
            type="checkbox"
            name="age"
            checked={age}
            onChange={(event) => setAge(event.target.checked)}
            aria-invalid={ageError ? true : undefined}
            aria-describedby={ageError ? "age-error" : undefined}
            className="size-6 shrink-0 accent-primary"
          />
          <span>
            <span className="block font-bold">{messages.welcome.ageLabel}</span>
            <span className="block text-sm text-muted-foreground">{messages.welcome.ageHint}</span>
          </span>
        </label>
        {ageError ? (
          <p id="age-error" role="alert" className="text-sm font-semibold text-accent-text">
            {ageError}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <label className={BOX_CARD}>
          <input
            type="checkbox"
            name="terms"
            checked={terms}
            onChange={(event) => setTerms(event.target.checked)}
            aria-invalid={termsError ? true : undefined}
            aria-describedby={termsError ? "terms-error" : undefined}
            className="size-6 shrink-0 accent-primary"
          />
          <span className="font-bold">
            <TermsLabel />
          </span>
        </label>
        {termsError ? (
          <p id="terms-error" role="alert" className="text-sm font-semibold text-accent-text">
            {termsError}
          </p>
        ) : null}
      </div>

      <p className="text-sm text-muted-foreground">{messages.welcome.privacyNote}</p>

      <div className="flex flex-col gap-2">
        <SubmitButton pendingLabel={messages.welcome.submitting} disabled={!age || !terms}>
          {messages.welcome.submit}
        </SubmitButton>
        {!age || !terms ? (
          <p className="text-center text-sm font-semibold">{messages.welcome.tickBoth}</p>
        ) : null}
        <p className="text-center text-sm text-muted-foreground">{messages.welcome.later}</p>
      </div>
    </form>
  );
}
