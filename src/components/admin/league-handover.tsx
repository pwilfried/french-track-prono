"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { cn } from "@/lib/utils";

const text = messages.adminLeagues.file;
/** The other members shown before « Voir n de plus ». */
const FIRST_OTHERS = 5;

/** `activity`: « 41 pronos en 30 jours », or when they last came. */
export type Heir = { id: string; pseudo: string; activity: string };

export type Handover = {
  /** The pseudo of the admin who does not come any more. */
  admin: string;
  days: number;
  /** The day of their latest activity, « 28 oct. 2026 ». */
  since: string;
  /** Who can take over, the proposed one first. */
  heirs: Heir[];
};

/** A league whose admin is inactive (#1326, mock-up boards/1323): the most active member proposed. */
export function LeagueHandover({
  handover: { admin, days, since, heirs },
  pending,
  onName,
}: {
  handover: Handover;
  pending: boolean;
  onName: (heir: Heir) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [proposed, ...others] = heirs;
  const rest = others.slice(FIRST_OTHERS);
  const line = (heir: Heir) => (
    <li key={heir.id}>
      <button
        type="button"
        disabled={pending}
        onClick={() => onName(heir)}
        className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left disabled:opacity-60"
      >
        <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{heir.pseudo}</span>
        <span className="shrink-0 text-sm text-muted-foreground">{heir.activity}</span>
      </button>
    </li>
  );
  return (
    <section
      aria-labelledby="handover"
      className="flex flex-col gap-3 rounded-2xl border border-game-gold-stroke bg-card p-3.5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="handover" className="font-bold">
          {text.handover.title(days)}
        </h2>
        <p className="text-sm [overflow-wrap:anywhere]">{text.handover.body(admin, since)}</p>
      </div>
      {proposed ? (
        <>
          <p className="-mb-1 text-sm font-semibold text-muted-foreground">
            {text.handover.proposed}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => onName(proposed)}
            className={cn(
              GAME_ACTION_BUTTON,
              "py-2 text-base leading-tight [overflow-wrap:anywhere]",
            )}
          >
            {pending
              ? text.handover.naming
              : text.handover.name(proposed.pseudo, proposed.activity)}
          </button>
          {others.length > 0 && (
            <button
              type="button"
              disabled={pending}
              aria-expanded={choosing}
              onClick={() => setChoosing((open) => !open)}
              className={GAME_OUTLINE_BUTTON}
            >
              {text.handover.other}
            </button>
          )}
          {choosing && others.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-border">
              <ul aria-label={text.handover.others} className="divide-y divide-border">
                {others.slice(0, FIRST_OTHERS).map(line)}
              </ul>
              {rest.length > 0 && (
                <details className="group border-t border-border">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center font-bold group-open:hidden">
                    {text.more(rest.length)}
                  </summary>
                  <ul className="divide-y divide-border">{rest.map(line)}</ul>
                </details>
              )}
            </div>
          )}
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {text.handover.note(admin)}
          </p>
        </>
      ) : (
        <p className="text-sm">{text.handover.none}</p>
      )}
    </section>
  );
}
