"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { reportError } from "@/lib/report-error";

import type { ActionNotice } from "./undo-notice";

/** How long « Annuler » stays after an action; the Historique offers it afterwards. */
const UNDO_MS = 10_000;

/** Takes a notice with « Annuler » away after ten seconds. */
export function useUndoExpiry(
  notice: ActionNotice | null,
  setNotice: (notice: ActionNotice | null) => void,
) {
  useEffect(() => {
    if (!notice || !("line" in notice) || !notice.line) return;
    const timer = setTimeout(() => setNotice(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);
}

/** One action of a file at a time, and what it did or why it failed. `context`: for the reports of errors. */
export function useAdminAction(context: string) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const run = (work: () => Promise<ActionNotice>) =>
    start(async () => {
      setNotice(null);
      let next: ActionNotice;
      try {
        next = await work();
      } catch (failure) {
        // The page the server sends the admin to, once the account or the league is deleted.
        unstable_rethrow(failure);
        reportError(failure, context);
        next = { error: messages.adminList.failed };
      }
      setNotice(next);
    });
  return { pending, notice, setNotice, run };
}
