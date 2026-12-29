"use client";

import { useActionState, useRef, type FormEvent } from "react";

import type { ErrorCode } from "@/application/errors";

import { sendSafely } from "./safe-action";

/**
 * `useActionState` for the forms of the players (#2959): when the network cuts the sending, the
 * screen stays, with the error in the state and the fields as the player filled them. Spread
 * `form` on the `<form>`.
 *
 * `unconfirmed`: what of the last answer must not stay next to that error (`{ saved: undefined }`).
 */
export function useSafeActionState<S extends { error?: ErrorCode | null }>(
  action: (previous: Awaited<S>, data: FormData) => Promise<S>,
  initial: Awaited<S>,
  unconfirmed?: Partial<S>,
) {
  const cut = useRef(false);
  const [state, send, pending] = useActionState<S, FormData>(async (previous, data) => {
    cut.current = false;
    const answer = await sendSafely(() => action(previous, data));
    if (answer.error !== "OFFLINE" && answer.error !== "CONNECTION_LOST") return answer as S;
    cut.current = true;
    return { ...previous, ...unconfirmed, error: answer.error };
  }, initial);
  const form = {
    action: send,
    // React resets a form once its action ends; `preventDefault` keeps what the player typed.
    onReset: (event: FormEvent<HTMLFormElement>) => {
      if (cut.current) event.preventDefault();
    },
  };
  return [state, form, pending] as const;
}
