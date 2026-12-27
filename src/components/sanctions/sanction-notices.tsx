"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import type { Outfit } from "@/domain/outfit";
import { reportError } from "@/lib/report-error";

import { RefereeCard, SanctionReason } from "./referee-card";

const text = messages.sanctions;

/** Tells the database the message was read, so that no other device shows it again. */
export type CloseNotice = () => Promise<void>;

/**
 * Closes the message even when it could not be saved: it then comes back at the next visit, the
 * player is never stuck behind it.
 */
function useClose(close: CloseNotice, then?: () => void) {
  return useActionState(async () => {
    try {
      await close();
    } catch (error) {
      reportError(error, "sanction-notice");
    }
    then?.();
    return true;
  }, false);
}

/**
 * « Carton jaune » (#2387, boards/2380 screen 1): a sheet over the home page of a warned player,
 * with the reason, until « J'ai compris »; neither Escape nor a touch outside closes it. When the
 * team replaced the pseudo (#2388, screen 9), it gives the provisional one and leads to another.
 */
export function YellowCardSheet({
  reason,
  outfit,
  newPseudo = null,
  close,
}: {
  reason: string;
  outfit: Outfit;
  /** The provisional pseudo, while the player has it. */
  newPseudo?: string | null;
  close: CloseNotice;
}) {
  const router = useRouter();
  const [closed, action, pending] = useClose(
    close,
    newPseudo === null ? undefined : () => router.push("/profil/modifier"),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal?.();
  }, []);
  if (closed) return null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="yellow-card-title"
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        // A second Escape would close it without asking `onCancel`.
        if (event.key === "Escape") event.preventDefault();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-game-card p-0 text-[15px] text-game-ink backdrop:bg-game-night/70 md:mx-auto md:mb-auto md:max-w-lg md:rounded-3xl"
    >
      <div className="flex flex-col gap-4 px-4 pt-[22px] pb-[calc(1.75rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <RefereeCard color="yellow" outfit={outfit} />
          <div className="min-w-0 flex-1">
            <h2
              id="yellow-card-title"
              className="font-game text-[32px] leading-[0.94] font-black uppercase"
            >
              {text.yellowTitle}
            </h2>
            <p className="mt-2 font-semibold">{text.yellowIntro}</p>
          </div>
        </div>
        <SanctionReason reason={reason}>
          {newPseudo !== null && (
            <p className="mt-2">
              {text.meanwhile} <strong>{newPseudo}</strong>.
            </p>
          )}
        </SanctionReason>
        <p>{text.yellowText}</p>
        <form action={action} className="flex flex-col gap-2.5">
          <button type="submit" disabled={pending} className={GAME_ACTION_BUTTON}>
            {pending ? text.closing : newPseudo === null ? text.understood : text.choosePseudo}
          </button>
          <a
            href={text.contactHref}
            className="inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-bold text-game-gold-text focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
          >
            {text.unfair}
          </a>
        </form>
      </div>
    </dialog>
  );
}

/** « Te revoilà en piste » (#2387, boards/2380 screen 5): the suspension is over, told once. */
export function BackOnTrack({ close }: { close: CloseNotice }) {
  const [closed, action, pending] = useClose(close);
  if (closed) return null;
  return (
    <section
      role="status"
      className="flex items-center gap-2.5 rounded-[14px] bg-game-tile py-3 pr-1.5 pl-3.5 text-game-ink"
    >
      <p className="min-w-0 flex-1 text-sm text-game-ink-soft">
        <strong className="block text-[15px] text-game-ink">{text.backTitle}</strong>
        {text.backText}
      </p>
      <form action={action}>
        <button
          type="submit"
          disabled={pending}
          aria-label={text.closeBack}
          className="flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none disabled:opacity-50"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
            <path
              d="M6 6l12 12M18 6L6 18"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </svg>
        </button>
      </form>
    </section>
  );
}
