"use client";

import { useId } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { useInviteShare } from "@/components/leagues/share-invite";
import { buttonVariants } from "@/components/ui/button";
import type { Animal as AnimalName } from "@/domain/band";
import { MIN_FAMILY_PLAYERS } from "@/domain/family-ranking";

const text = messages.familyRanking;

/**
 * A family with too few players who agreed (#1342): no ranking yet, but how many they are on a gold
 * gauge, and a button to bring the club in (the phone's share sheet, or the link copied).
 */
export function FamilyNotEnough({
  animal,
  players,
  min = MIN_FAMILY_PLAYERS,
}: {
  animal: AnimalName;
  players: number;
  min?: number;
}) {
  const { copied, share } = useInviteShare({
    path: "/",
    title: messages.familyRanking.invite,
    text: text.inviteText,
  });
  const titleId = useId();
  const filled = Math.min(100, Math.round((players / min) * 100));
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col items-center gap-3 rounded-card bg-card p-5 text-center"
    >
      <Animal kind={animal} size="large" />
      <h2
        id={titleId}
        className="font-display text-lg font-extrabold uppercase leading-tight [overflow-wrap:anywhere]"
      >
        {text.notEnoughTitle(text.plural[animal])}
      </h2>
      <p className="text-sm text-muted-foreground">{text.notEnoughText(min, players)}</p>
      <div className="flex w-full items-center gap-3">
        <div
          role="meter"
          aria-valuemin={0}
          aria-valuemax={min}
          aria-valuenow={players}
          aria-label={text.gaugeLabel(players, min)}
          className="h-3 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-secondary" style={{ width: `${filled}%` }} />
        </div>
        <span className="font-mono text-sm font-bold tabular-nums">{text.gauge(players, min)}</span>
      </div>
      <button type="button" onClick={share} className={`${buttonVariants()} w-full`}>
        {text.invite}
      </button>
      <p role="status" className="text-sm font-semibold empty:hidden">
        {copied ? text.inviteCopied : ""}
      </p>
    </section>
  );
}
