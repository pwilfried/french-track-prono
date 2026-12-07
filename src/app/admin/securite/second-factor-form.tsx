"use client";

import { useActionState, useEffect } from "react";

import { Field } from "@/components/account/field";
import { SubmitButton } from "@/components/account/submit-button";

import { messages } from "../../messages.fr";
import {
  startEnrolmentAction,
  verifySecondFactorAction,
  type EnrolmentState,
  type VerifyState,
} from "./actions";

const text = messages.adminSecondFactor;

/**
 * Sets up the authenticator app (`enroll`: QR code and code de secours, then its first code) or
 * asks for its code (`verify`). The QR code stays on screen after a wrong code.
 */
export function SecondFactorForm({
  mode,
  fresh,
  home,
}: {
  mode: "enroll" | "verify";
  fresh: boolean;
  /** The back-office page opened once the code is right. */
  home: string;
}) {
  const [enrolled, start] = useActionState<EnrolmentState>(startEnrolmentAction, {});

  if (mode === "verify") {
    return (
      <>
        <p>{fresh ? text.freshIntro : text.verifyIntro}</p>
        <CodeForm home={home} />
        <p className="text-sm text-muted-foreground">{text.lost}</p>
      </>
    );
  }

  const enrolment = enrolled.enrolment;
  if (!enrolment) {
    return (
      <>
        <p>{text.enrollIntro}</p>
        {enrolled.error ? (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[enrolled.error]}
          </p>
        ) : null}
        <form action={start}>
          <SubmitButton pendingLabel={text.starting}>{text.start}</SubmitButton>
        </form>
      </>
    );
  }

  return (
    <>
      <p className="font-semibold">{text.scan}</p>
      {/* Black on white in both themes: the apps read it best so. */}
      <div className="self-center rounded-card bg-white p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URL from the auth server */}
        <img src={enrolment.qrCode} alt={text.qrAlt} width={200} height={200} />
      </div>
      <div className="flex flex-col gap-2 rounded-card bg-muted p-4 text-sm">
        <p>{text.secretLabel}</p>
        <p
          data-testid="second-factor-secret"
          className="select-all break-all text-base font-bold tracking-wider"
        >
          {enrolment.secret}
        </p>
        <p className="text-muted-foreground">{text.secretKeep}</p>
      </div>
      <p className="font-semibold">{text.codeStep}</p>
      <CodeForm factorId={enrolment.factorId} home={home} />
    </>
  );
}

/** The six digits of the app. Right, the back-office opens with a full page load. */
function CodeForm({ factorId, home }: { factorId?: string; home: string }) {
  const [state, verify] = useActionState<VerifyState, FormData>(verifySecondFactorAction, {});
  useEffect(() => {
    if (state.done) window.location.assign(home);
  }, [state.done, home]);
  return (
    <form action={verify} noValidate className="flex flex-col gap-4">
      {factorId ? <input type="hidden" name="factorId" value={factorId} /> : null}
      <Field
        id="code"
        name="code"
        label={text.codeLabel}
        error={state.error ? messages.errors[state.error] : undefined}
        inputMode="numeric"
        autoComplete="one-time-code"
        // Six digits; room for a typed « 123 456 », which the server tidies.
        maxLength={10}
        placeholder="••••••"
        required
        className="min-h-16 text-center text-3xl font-extrabold tracking-[0.4em]"
      />
      {state.done ? (
        <p role="status" className="text-sm font-semibold text-success-text">
          {text.done}
        </p>
      ) : (
        <SubmitButton pendingLabel={text.verifying}>{text.verify}</SubmitButton>
      )}
    </form>
  );
}
