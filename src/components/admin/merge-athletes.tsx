"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { DuplicateSide } from "@/application/edit-athlete";
import { SubmitButton } from "@/components/account/submit-button";
import { CountryFlag } from "@/components/athletes/country-flag";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const text = messages.adminAthletes.duplicate;

/** One of the two files of a possible duplicate (#1318): the name, then what tells it apart. */
export function DuplicateFile({ side }: { side: DuplicateSide }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-muted p-3">
      <p className="flex items-center gap-2 font-semibold">
        <span aria-hidden="true">
          <CountryFlag code={side.countryCode} />
        </span>
        <span className="min-w-0 break-words">{side.name}</span>
      </p>
      <p className="text-sm text-muted-foreground">
        {side.countryCode}, {side.discipline ?? text.noDiscipline}, {text.entries(side.entries)},{" "}
        {text.predictions(side.predictions)}, {side.fromWikidata ? text.wikidata : text.byHand}
      </p>
    </div>
  );
}

/** What suggests two different people: their countries, their main disciplines. */
function differences(keep: DuplicateSide, drop: DuplicateSide): string[] {
  const lines: string[] = [];
  if (keep.countryCode !== drop.countryCode) {
    lines.push(text.confirm.country(keep.countryCode, drop.countryCode));
  }
  if (keep.discipline && drop.discipline && keep.discipline !== drop.discipline) {
    lines.push(text.confirm.discipline(keep.discipline, drop.discipline));
  }
  return lines;
}

/**
 * « Fusionner » on a possible duplicate (#3032): a sheet shows which file is kept, which one goes
 * and what sets them apart; only its own button merges, because a merge cannot be undone.
 */
export function MergeAthletes({
  keep,
  drop,
  fields,
  action,
  className,
}: {
  keep: DuplicateSide;
  drop: DuplicateSide;
  /** What the action needs besides `athleteId` (the file that goes) and `intoId`. */
  fields: Record<string, string>;
  action: (data: FormData) => Promise<void>;
  /** The button that opens the sheet. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const apart = differences(keep, drop);
  const send = async (data: FormData) => {
    try {
      await action(data);
    } finally {
      // A refusal is said on the page, under the sheet.
      setOpen(false);
    }
  };
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({}), "w-full", className)}
      >
        {text.merge}
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={text.confirm.title}>
        <form action={send} className="flex flex-col gap-3">
          <input type="hidden" name="athleteId" value={drop.athleteId} />
          <input type="hidden" name="intoId" value={keep.athleteId} />
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <dl className="flex flex-col gap-3">
            {[
              { label: text.confirm.keep, side: keep },
              { label: text.confirm.drop, side: drop },
            ].map(({ label, side }) => (
              <div key={side.athleteId} className="flex flex-col gap-1">
                <dt className="text-sm font-bold">{label}</dt>
                <dd>
                  <DuplicateFile side={side} />
                </dd>
              </div>
            ))}
          </dl>
          {apart.length > 0 && (
            <div className="rounded-2xl bg-gold-soft px-3.5 py-3 text-sm text-gold-ink">
              {apart.map((line) => (
                <p key={line} className="break-words font-bold">
                  {line}
                </p>
              ))}
              <p>{text.confirm.check}</p>
            </div>
          )}
          <p className="text-sm">{messages.adminAthletes.merge.confirmBody}</p>
          <SubmitButton pendingLabel={messages.adminAthletes.merge.merging}>
            {messages.adminAthletes.merge.confirm}
          </SubmitButton>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            {messages.adminAthletes.merge.cancel}
          </button>
        </form>
      </BottomSheet>
    </>
  );
}
