"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";

const text = messages.sanctions;

/** The running suspension of the signed-in player, as the pages need it: its end, null for good. */
export type Suspension = { endsAt: Date | null };

const SuspensionContext = createContext<Suspension | null>(null);

/** Set around a page by `withSuspension` (src/app/suspension.tsx); null: the player may play. */
export function SuspensionProvider({
  suspension,
  children,
}: {
  suspension: Suspension | null;
  children: ReactNode;
}) {
  return <SuspensionContext value={suspension}>{children}</SuspensionContext>;
}

/** True while the signed-in player is suspended: what plays or writes to the others is off. */
export function useSuspended(): boolean {
  return useContext(SuspensionContext) !== null;
}

/**
 * « Suspendu jusqu'au 29 décembre » (#2387, boards/2380 screen 3) at the top of a final, a league
 * or a mercato, with « Voir pourquoi » to the card of the home page. Nothing for the others. When
 * it comes up on a page already open (the database just refused), it scrolls into view.
 */
export function SuspensionBanner() {
  const suspension = useContext(SuspensionContext);
  const box = useRef<HTMLDivElement>(null);
  const suspended = suspension !== null;
  const wasSuspended = useRef(suspended);
  useEffect(() => {
    // Behind an open sheet, the refusal is told in the sheet: the page keeps its place.
    if (suspended && !wasSuspended.current && !document.querySelector("dialog[open]"))
      box.current?.scrollIntoView({ block: "center" });
    wasSuspended.current = suspended;
  }, [suspended]);
  if (!suspension) return null;
  return (
    <div
      ref={box}
      role="status"
      className="flex items-center gap-3.5 rounded-[14px] bg-game-tile px-3.5 py-3 text-[15px] text-game-ink"
    >
      <span
        aria-hidden="true"
        className="h-[37px] w-[26px] shrink-0 rotate-[9deg] rounded bg-game-action shadow-[0_2px_0_var(--game-action-shadow)]"
      />
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <span className="font-bold">{text.short(suspension.endsAt)}</span>
        <Link
          href="/"
          className="-mb-2.5 -mt-1 inline-flex min-h-11 items-center text-sm font-bold text-game-gold-text underline underline-offset-4 focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          {text.why}
        </Link>
      </span>
    </div>
  );
}

/**
 * Around the forms and buttons that play or write to the others: all disabled while the player is
 * suspended. The database refuses anyway (#2380); this only spares a useless tap.
 */
export function PlayFieldset({ children }: { children: ReactNode }) {
  return (
    <fieldset disabled={useSuspended()} className="contents disabled:[&_button]:opacity-60">
      {children}
    </fieldset>
  );
}
