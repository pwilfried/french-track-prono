"use client";

import type { ReactNode } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { useSafeActionState } from "@/lib/use-safe-action-state";

/**
 * A form whose action answers nothing (it closes a message or opens another page): when the network
 * cuts it, the page stays and says so under the button (#2959).
 */
export function SafeForm({
  action,
  className,
  children,
}: {
  action: (data: FormData) => void | Promise<void>;
  className?: string;
  children: ReactNode;
}) {
  const [state, form] = useSafeActionState<{ error?: ErrorCode }>(async (_, data) => {
    await action(data);
    return {};
  }, {});
  return (
    <form {...form} className={className}>
      {children}
      {state.error && (
        <p role="alert" className="w-full text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
    </form>
  );
}
