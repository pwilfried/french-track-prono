"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { RestEffects } from "@/application/cancel-event";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { CancellationForm, Refused, type CancellationAction } from "./cancellation-form";

const text = messages.adminEvent.cancellation;
const rest = messages.admin.cancelRest;

/**
 * « Annuler le reste de la compétition » (#2383): a sheet over « Soirées », one reason for every
 * final without a result. Nothing is sent without the numbers of what changes (`effects` null: they
 * could not be read).
 */
export function CancelRest({
  slug,
  competition,
  effects,
  action,
}: {
  slug: string;
  competition: string;
  effects: RestEffects | null;
  action: CancellationAction;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 w-full py-2")}
      >
        {rest.open}
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={rest.title}
        header={
          <p className="-mt-2 text-sm break-words text-muted-foreground">
            {effects ? rest.subtitle(competition, effects.finals + effects.unchanged) : competition}
          </p>
        }
      >
        {/* A new form each time: the reason of a sheet closed does not come back. */}
        {open &&
          (effects === null ? (
            <Refused error="EVENTS_UNAVAILABLE" />
          ) : effects.finals === 0 ? (
            <Refused error="CANCELLATION_NOTHING_LEFT" />
          ) : (
            <CancellationForm
              slug={slug}
              changes={[
                { count: effects.finals, label: rest.finals(effects.finals) },
                { count: effects.jokers, label: text.effect.jokers(effects.jokers) },
                { count: effects.unchanged, label: rest.unchanged(effects.unchanged) },
              ].filter(({ count }) => count > 0)}
              submitLabel={rest.submit(effects.finals)}
              footnote={rest.footnote}
              action={action}
            />
          ))}
      </BottomSheet>
    </>
  );
}
