"use client";

import { type InputHTMLAttributes } from "react";

import { Captcha } from "@/components/account/captcha";
import { SubmitButton } from "@/components/account/submit-button";
import { Check, Lock } from "@/components/game/icons";
import { MAX_EMAIL_LENGTH } from "@/domain/auth";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { messages } from "../messages.fr";
import { signInAction, type SignInState } from "./actions";

/** The red action button of the game direction, on every submit of the sign-in. */
const ACTION =
  "min-h-14 w-full rounded-2xl bg-game-action px-4 text-[17px] font-extrabold text-white shadow-[0_5px_0_var(--game-action-shadow)] hover:bg-game-action focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-0.5 active:shadow-[0_3px_0_var(--game-action-shadow)] motion-reduce:active:translate-y-0";

/** The track strip: tartan, lane lines, finish line and a « ??? » bib. Decoration only. */
function TrackStrip() {
  return (
    <div
      aria-hidden="true"
      className="relative h-[150px] overflow-hidden bg-game-tartan [background-image:repeating-linear-gradient(180deg,transparent_0_35px,rgb(255_255_255/0.85)_35px_37px)]"
    >
      <div className="absolute inset-y-0 right-[46px] w-4 bg-game-finish [background-image:linear-gradient(45deg,var(--game-finish)_25%,transparent_25%,transparent_75%,var(--game-finish)_75%),linear-gradient(45deg,var(--game-finish)_25%,var(--game-lane)_25%,var(--game-lane)_75%,var(--game-finish)_75%)] [background-position:0_0,8px_8px] [background-size:16px_16px]" />
      <div className="absolute left-6 top-[22px] flex h-[106px] w-[150px] -rotate-5 flex-col overflow-hidden rounded-[10px] bg-white shadow-[0_8px_0_rgb(0_0_0/0.18)]">
        <div className="h-[18px] bg-game-action" />
        <div className="flex flex-1 items-center justify-center font-game text-[56px] font-black leading-none tracking-[1px] text-game-bib-ink">
          {messages.signIn.bibMark}
        </div>
        <div className="flex justify-between px-3 pb-2">
          <span className="size-2 rounded-full bg-game-medal-silver" />
          <span className="size-2 rounded-full bg-game-medal-silver" />
        </div>
      </div>
      <p className="absolute left-[196px] top-10 font-game text-[22px] font-extrabold leading-[1.05] text-white">
        {messages.signIn.bibWaiting}
      </p>
    </div>
  );
}

/** Labelled field of the game direction: a 52 px box, its hint or its error under it. */
function GameField({
  id,
  label,
  hint,
  error,
  className = "",
  ...input
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
} & InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`min-h-[52px] rounded-2xl border-2 bg-game-card px-3.5 text-base font-medium text-game-ink placeholder:text-game-ink-muted focus-visible:border-game-gold-stroke focus-visible:outline-none ${
          error ? "border-game-alert-text" : "border-game-edge-strong"
        } ${className}`}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-semibold text-game-alert-text">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="flex items-center gap-1.5 text-[13px] text-game-ink-muted">
          <Lock className="size-3.5 shrink-0" />
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Sign-in and sign-up are one flow: an e-mail, then the code it receives. `eventName` is the
 * open event the visitor came from, kept in view on the e-mail screen.
 */
export function SignInForm({
  next,
  linkError,
  eventName,
}: {
  next: string;
  linkError: boolean;
  eventName: string | null;
}) {
  const [current, form] = useSafeActionState<SignInState>(
    signInAction,
    { step: "email", email: "" },
    { resent: undefined },
  );

  if (current.step === "email") {
    return (
      <div className="game-surface flex flex-1 flex-col">
        {eventName ? (
          <p
            role="note"
            className="mx-4 mt-4 rounded-card bg-primary-soft p-4 text-sm font-semibold text-primary-ink sm:mx-auto sm:w-full sm:max-w-md"
          >
            {messages.signIn.eventWaiting(eventName)}
          </p>
        ) : null}
        <TrackStrip />
        <div className="mx-auto flex w-full max-w-md flex-col gap-[18px] px-4 pb-6 pt-[22px]">
          <header className="flex flex-col gap-2">
            <h1 className="font-game text-[40px] font-black uppercase leading-[0.95]">
              {messages.signIn.title}
            </h1>
            <p className="text-[15px] leading-[1.45] text-game-ink-soft">
              {messages.signIn.subtitle}
            </p>
          </header>
          <form {...form} noValidate className="flex flex-col gap-3.5">
            <GameField
              id="email"
              name="email"
              type="email"
              label={messages.signIn.emailLabel}
              hint={messages.signIn.emailHint}
              error={current.error ? messages.errors[current.error] : undefined}
              defaultValue={current.email}
              autoComplete="email"
              inputMode="email"
              maxLength={MAX_EMAIL_LENGTH}
              placeholder={messages.signIn.emailPlaceholder}
              required
            />
            {linkError && !current.error ? (
              <p role="alert" className="text-sm font-semibold text-game-alert-text">
                {messages.signIn.linkInvalid}
              </p>
            ) : null}
            <Captcha />
            <SubmitButton intent="send" pendingLabel={messages.signIn.sending} className={ACTION}>
              {messages.signIn.send}
            </SubmitButton>
          </form>
          <ul className="flex flex-col gap-2.5 rounded-2xl bg-game-card p-3.5 text-sm">
            {messages.signIn.perks.map((perk) => (
              <li key={perk} className="flex items-center gap-2.5">
                <Check className="size-[18px] shrink-0 text-game-gold-stroke" strokeWidth={2.5} />
                {perk}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  // « Autre e-mail » shows at the top left but comes last in the form, so that pressing Enter
  // in the code field signs in rather than going back.
  return (
    <form {...form} noValidate className="game-surface relative flex flex-1 flex-col">
      <input type="hidden" name="email" value={current.email} />
      <input type="hidden" name="next" value={next} />
      <div className="mx-auto flex w-full max-w-md flex-col gap-[18px] px-4 pb-6 pt-5">
        <header className="flex flex-col gap-2 pt-12">
          <p className="font-game text-base font-extrabold uppercase tracking-wide text-game-gold-text">
            {messages.signIn.step}
          </p>
          <h1 className="font-game text-[40px] font-black uppercase leading-[0.95]">
            {messages.signIn.codeTitle}
          </h1>
          <p className="text-[15px] leading-[1.45] text-game-ink-soft">
            {messages.signIn.codeIntroBefore}{" "}
            <strong className="break-all font-bold text-game-ink">{current.email}</strong>
            {messages.signIn.codeIntroAfter}
          </p>
        </header>
        <div className="flex flex-col gap-2">
          <label htmlFor="code" className="text-sm font-bold">
            {messages.signIn.codeLabel}
          </label>
          <div
            className={`overflow-hidden rounded-[14px] bg-white shadow-[0_6px_0_rgb(0_0_0/0.18)] ${
              current.error ? "ring-4 ring-game-alert-text" : ""
            }`}
          >
            <div className="h-3.5 bg-game-action" />
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              // Six digits; room for a pasted « 123 456 », which the server tidies.
              maxLength={10}
              placeholder="••••••"
              required
              aria-invalid={current.error ? true : undefined}
              aria-describedby={current.error ? "code-error" : undefined}
              className="min-h-[72px] w-full bg-transparent px-3 text-center font-game text-[48px] font-black tabular-nums tracking-[0.2em] text-game-bib-ink placeholder:text-game-medal-silver focus-visible:outline-none"
            />
          </div>
          {current.error ? (
            <p id="code-error" role="alert" className="text-sm font-semibold text-game-alert-text">
              {messages.errors[current.error]}
            </p>
          ) : null}
        </div>
        {current.resent ? (
          <p role="status" className="text-sm font-semibold text-game-win-text">
            {messages.signIn.resent}
          </p>
        ) : null}
        <Captcha />
        <SubmitButton intent="verify" pendingLabel={messages.signIn.verifying} className={ACTION}>
          {messages.signIn.verify}
        </SubmitButton>
        <div className="flex flex-col gap-2.5 rounded-2xl bg-game-nav p-3.5 text-sm">
          <p className="font-semibold">{messages.signIn.linkTip}</p>
          <p className="text-game-ink-soft">{messages.signIn.codeNote}</p>
          <SubmitButton
            intent="resend"
            variant="outline"
            pendingLabel={messages.signIn.sending}
            noValidate
          >
            {messages.signIn.resend}
          </SubmitButton>
        </div>
      </div>
      <div className="absolute left-4 top-5 sm:left-[max(1rem,calc(50%-14rem))]">
        <SubmitButton
          intent="change"
          variant="outline"
          pendingLabel={messages.signIn.changeEmail}
          className="px-4 text-sm"
          noValidate
        >
          {messages.signIn.changeEmail}
        </SubmitButton>
      </div>
    </form>
  );
}
