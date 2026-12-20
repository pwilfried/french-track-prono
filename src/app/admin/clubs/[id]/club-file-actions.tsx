"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";

import { mergeClubAction, validateClubsAction } from "../actions";

const text = messages.adminClubFile;

/** A club to validate that looks like this one: « Valider à part » or « Fusionner ici ». */
export function ClubFileActions({
  intro,
  clubId,
  intoId,
}: {
  intro: string;
  clubId: string;
  intoId: string;
}) {
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<string | null>(null);
  const run = (work: () => Promise<{ error?: keyof typeof messages.errors }>, done: string) =>
    start(async () => {
      const result = await work();
      setOutcome(result.error ? messages.errors[result.error] : done);
    });
  const button =
    "inline-flex min-h-12 items-center justify-center rounded-xl px-3 font-bold disabled:opacity-60";
  return (
    <section className="flex flex-col gap-3 rounded-card border border-gold bg-muted p-3.5">
      <p className="text-sm">{intro}</p>
      {outcome ? (
        <p role="status" className="text-sm font-semibold">
          {outcome}
        </p>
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
