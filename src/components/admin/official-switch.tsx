import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.adminLeagues.file.official;

/** « Ligue officielle » in the file of a public league (#1327, mock-up boards/1323). */
export function OfficialSwitch({
  official,
  asPlayer,
  pending,
  onSwitch,
}: {
  official: boolean;
  /** With the link to its card in « Découvrir ». */
  asPlayer: boolean;
  pending: boolean;
  onSwitch: (official: boolean) => void;
}) {
  return (
    <section
      aria-labelledby="official-switch"
      className="flex flex-col gap-1 rounded-2xl bg-card p-3.5"
    >
      <button
        type="button"
        role="switch"
        aria-checked={official}
        aria-labelledby="official-switch"
        aria-describedby="official-switch-help"
        disabled={pending}
        onClick={() => onSwitch(!official)}
        className="-m-1.5 flex min-h-11 items-center gap-3 rounded-xl p-1.5 text-left focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span id="official-switch" className="block font-bold">
            {text.title}
          </span>
          <span id="official-switch-help" className="block text-sm text-muted-foreground">
            {text.help}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors motion-reduce:transition-none",
            official ? "bg-game-gold" : "bg-muted-foreground/40",
          )}
        >
          <span
            className={cn(
              "size-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none",
              official && "translate-x-6",
            )}
          />
        </span>
      </button>
      {pending && (
        <p role="status" className="text-sm font-semibold">
          {messages.adminLeagues.file.pending}
        </p>
      )}
      {asPlayer && (
        <Link
          href="/ligues?onglet=decouvrir"
          className="inline-flex min-h-11 items-center self-start text-sm font-semibold underline"
        >
          {text.asPlayer}
        </Link>
      )}
    </section>
  );
}
