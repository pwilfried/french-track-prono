"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";

import { mergeClubAction, undoClubChangeAction, validateClubsAction } from "../actions";

const text = messages.adminClubFile;

/** A club to validate that looks like this one: « Valider à part » or « Fusionner ici ». */
export function ClubFileActions({
  lookalike,
}: {
  lookalike: { intro: string; clubId: string; intoId: string } | null;
}) {
  // The card outlives its club: once validated or merged, the page no longer has a look-alike,
  // but the admin still needs « Annuler » (#2054).
  const [shown, setShown] = useState(lookalike);
  if (lookalike && lookalike.clubId !== shown?.clubId) setShown(lookalike);
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<string | null>(null);
  // What the last undo said: the two buttons come back under it.
  const [note, setNote] = useState<string | null>(null);
  const [undoable, setUndoable] = useState(false);
  if (!shown) return null;
  const { intro, clubId, intoId } = shown;
  const run = (
    work: () => Promise<{ error?: keyof typeof messages.errors }>,
    done: string,
    isUndo = false,
  ) =>
    start(async () => {
      const result = await work();
      if (result.error) {
        setOutcome(messages.errors[result.error]);
        // A failed undo can be tried again, unless the club changed since.
        setUndoable(isUndo && result.error !== "CLUB_UNDO_CHANGED");
      } else if (isUndo) {
        setOutcome(null);
        setNote(done);
      } else {
        setNote(null);
        setOutcome(done);
        setUndoable(true);
      }
    });
  const button =
    "inline-flex min-h-12 items-center justify-center rounded-xl px-3 font-bold disabled:opacity-60";
  return (
    <section
      aria-label={text.lookalikeLabel}
      className="flex flex-col gap-3 rounded-card border border-gold bg-muted p-3.5"
    >
      <p className="text-sm">{intro}</p>
      {note && (
        <p role="status" className="text-sm font-semibold">
          {note}
        </p>
      )}
      {outcome ? (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-sm font-semibold">
            {outcome}
          </p>
          {undoable && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => undoClubChangeAction(clubId), text.undone, true)}
              className="inline-flex min-h-11 shrink-0 items-center px-2.5 font-bold underline disabled:opacity-60"
            >
              {pending ? text.pending : text.undo}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => validateClubsAction([clubId]), text.validatedApart)}
            className={`${button} border border-border`}
          >
            {pending ? text.pending : text.validateApart}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => mergeClubAction(clubId, intoId), text.mergedHere)}
            className={`${button} bg-brand text-brand-foreground`}
          >
            {pending ? text.pending : text.mergeHere}
          </button>
        </div>
      )}
    </section>
  );
}
