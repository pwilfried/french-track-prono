import type { ComponentProps } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";

const text = messages.manager;

/**
 * The presentation of « Rejoindre une ligue » on the Manager home (#1482): the code and its button
 * on one line, the refusal in clear text under them. The form around it brings the action.
 */
export function JoinWithCodeView({
  action,
  onReset,
  pending = false,
  error,
  defaultValue = "",
}: {
  action?: (formData: FormData) => void;
  onReset?: ComponentProps<"form">["onReset"];
  pending?: boolean;
  error?: ErrorCode;
  defaultValue?: string;
}) {
  const errorId = "join-code-error";
  return (
    <form action={action} onReset={onReset} noValidate className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label htmlFor="home-code" className="sr-only">
          {text.codeLabel}
        </label>
        <input
          id="home-code"
          name="code"
          defaultValue={defaultValue}
          maxLength={12}
          placeholder={text.joinCodePlaceholder}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-h-12 min-w-0 flex-1 rounded-xl game-night-tokens bg-game-night text-game-ink px-3 font-game text-xl font-black uppercase placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:normal-case placeholder:text-game-ink-soft ring-2 ring-game-line"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-12 shrink-0 rounded-xl bg-white px-4 font-bold text-game-bib-ink disabled:opacity-70"
        >
          {pending ? text.joinChecking : text.joinCodeSubmit}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[error]}
        </p>
      )}
    </form>
  );
}
