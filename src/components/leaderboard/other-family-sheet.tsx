"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { Animal as AnimalName } from "@/domain/band";

import { addChipClass } from "./scope-chips";

const text = messages.familyRanking;

/** A family the sheet offers: its animal, how many players agreed, where its ranking is. */
export type OtherFamily = { animal: AnimalName; players: number; href: string };

/**
 * « ＋ Autre famille » (#1342): a dashed chip that opens a sheet over the ranking with the other
 * families of the band, two by two, each with the number of players who agreed. Choosing one
 * opens its ranking, where it joins the chips. Nothing shows when there is no other family.
 */
export function OtherFamilySheet({ families }: { families: OtherFamily[] }) {
  const [open, setOpen] = useState(false);
  if (families.length === 0) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={addChipClass}
      >
        {text.other}
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={text.sheetTitle}>
        <ul className="grid grid-cols-2 gap-2">
          {families.map((family) => (
            <li key={family.animal} className="flex">
              <Link
                href={family.href}
                onClick={() => setOpen(false)}
                className="flex min-h-11 w-full min-w-0 flex-col items-center gap-1 rounded-2xl border-2 border-border bg-card px-2 py-3 text-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
              >
                <Animal kind={family.animal} size="medium" />
                <span className="font-display text-sm font-extrabold leading-tight break-words">
                  {messages.band.animals[family.animal]}
                </span>
                <span className="text-xs leading-tight text-muted-foreground break-words">
                  {messages.band.families[family.animal]}
                </span>
                <span className="font-mono text-xs font-bold tabular-nums">
                  {text.sheetPlayers(family.players)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </>
  );
}
