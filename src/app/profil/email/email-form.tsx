"use client";

import { Field } from "@/components/account/field";
import { SubmitButton } from "@/components/account/submit-button";
import { MAX_EMAIL_LENGTH } from "@/domain/auth";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { messages } from "../../messages.fr";
import { changeEmailAction, type EmailChangeState } from "./actions";

const text = messages.changeEmail;

/** Three steps (#1278): the new address, the code of the current address, the code of the new one. */
export function EmailForm({ currentEmail }: { currentEmail: string }) {
  const [state, form] = useSafeActionState<EmailChangeState>(changeEmailAction, {
    step: "ask",
    email: "",
    currentEmail,
  });
  const error = state.error ? messages.errors[state.error] : undefined;

  if (state.step !== "ask") {
    const old = state.step === "old";
    return (
      // The key resets the code field when the second step comes.
      <form key={state.step} {...form} noValidate className="flex flex-col gap-5">
        <p role="status" className="rounded-card bg-muted p-4 break-words">
          {old ? text.sentOld(state.currentEmail) : text.sentNew(state.email)}
        </p>
        <Field
          id="code"
          name="code"
          label={old ? text.oldCodeLabel : text.newCodeLabel}
          error={error}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
        />
        <SubmitButton pendingLabel={text.confirming}>{old ? text.next : text.confirm}</SubmitButton>
      </form>
    );
  }
  return (
    <form {...form} noValidate className="flex flex-col gap-5">
      <Field
        id="email"
        name="email"
        type="email"
        label={text.emailLabel}
        hint={text.emailHint}
        error={error}
        defaultValue={state.email}
        autoComplete="email"
        inputMode="email"
        maxLength={MAX_EMAIL_LENGTH}
      />
      <SubmitButton pendingLabel={text.sending}>{text.send}</SubmitButton>
    </form>
  );
}
