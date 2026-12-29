"use client";

import Link from "next/link";

import { SubmitButton } from "@/components/account/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { messages } from "../../messages.fr";
import { deleteAccountAction, type DeleteAccountState } from "./actions";

export function DeleteForm() {
  const [state, form] = useSafeActionState<DeleteAccountState>(deleteAccountAction, {});
  // The answer lost, the account may be gone: a second try then asks to sign in.
  const text =
    state.error === "CONNECTION_LOST"
      ? messages.deleteAccount.connectionLost
      : state.error && messages.errors[state.error];

  return (
    <form {...form} noValidate className="flex flex-col gap-5">
      <p className="rounded-card bg-muted p-4">{messages.deleteAccount.whatGoes}</p>
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="confirm"
          aria-invalid={text ? true : undefined}
          aria-describedby={text ? "confirm-error" : undefined}
          className="size-7 shrink-0 accent-primary"
        />
        <span className="font-bold">{messages.deleteAccount.confirmLabel}</span>
      </label>
      {text ? (
        <p id="confirm-error" role="alert" className="text-sm font-semibold text-accent-text">
          {text}
        </p>
      ) : null}
      <SubmitButton pendingLabel={messages.deleteAccount.submitting}>
        {messages.deleteAccount.submit}
      </SubmitButton>
      <Link href="/profil/reglages" className={`${buttonVariants({ variant: "muted" })} w-full`}>
        {messages.deleteAccount.cancel}
      </Link>
    </form>
  );
}
