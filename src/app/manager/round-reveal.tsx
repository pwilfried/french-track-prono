"use client";

import Link from "next/link";
import { useState } from "react";

import type { ManagerRoundReveal } from "@/application/manager-reveal";
import { messages } from "@/app/messages.fr";
import { SafeForm } from "@/components/account/safe-form";
import { SubmitButton } from "@/components/account/submit-button";
import { RevealCard } from "@/components/manager/reveal-card";
import { RoundSummary } from "@/components/manager/round-summary";
import { ChevronLeft } from "@/components/game/icons";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { cn } from "@/lib/utils";

import { leaveRoundRevealAction } from "./reveal-actions";

const text = messages.roundReveal;

/** A figure of the tally; the credits left are in gold. */
function Figure({ label, value, gold = false }: { label: string; value: string; gold?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse justify-end rounded-[14px] p-2.5",
        gold ? "bg-game-gold text-game-night" : "bg-game-card text-game-ink ring-1 ring-game-line",
      )}
    >
      <dt className={cn("text-xs", gold ? "font-bold" : "text-game-ink-soft")}>{label}</dt>
      <dd className="font-game text-[26px] leading-none font-black tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * The reveal of a closed round (#604), in two steps. First « L'heure de vérité », on night blue:
 * the player's bids face down, turned over one by one or all at once, then their tally. Then every
 * bid of the round. `step` "all" opens the second step directly (the summary read again from the
 * mercato).
 */
export function RoundReveal({
  leagueId,
  leagueName = null,
  reveal,
  step: firstStep,
}: {
  leagueId: string;
  leagueName?: string | null;
  reveal: ManagerRoundReveal;
  step: "cards" | "all";
}) {
  const [step, setStep] = useState(firstStep);
  const [shown, setShown] = useState(0);
  const done = shown >= reveal.cards.length;
  const { tally } = reveal;

  if (step === "all") {
    return (
      <div className="game-surface mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
        <RoundSummary round={reveal.round} athletes={reveal.athletes} />
        {/* A server action, not a link: the round is marked seen before the mercato opens, which
            drops the cached « open the reveal » answer of the mercato (#1120). */}
        <SafeForm action={leaveRoundRevealAction} className="flex flex-col gap-2">
          <input type="hidden" name="league" value={leagueId} />
          <input type="hidden" name="round" value={reveal.round} />
          <SubmitButton pendingLabel={text.backingToMercato} className={GAME_ACTION_BUTTON}>
            {text.backToMercato}
          </SubmitButton>
        </SafeForm>
        <Link href={`/manager/${leagueId}/equipe`} className={GAME_OUTLINE_BUTTON}>
          {text.seeTeam}
        </Link>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="reveal-title"
      className="game-surface flex flex-1 flex-col bg-game-page text-game-ink"
    >
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-7">
        <header className="flex flex-col gap-1.5 pt-3">
          <Link
            href={`/manager/${leagueId}`}
            className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-bold text-game-ink-soft"
          >
            <ChevronLeft className="size-4" />
            {leagueName ?? messages.manager.back}
          </Link>
          <h1 id="reveal-title" className={PAGE_TITLE}>
            {text.title}
          </h1>
          <p className="text-game-ink-soft">{text.subtitle(reveal.round)}</p>
        </header>
        {reveal.cards.length === 0 ? (
          <p className="rounded-card bg-game-card p-4 text-center text-sm font-semibold ring-1 ring-game-line">
            {text.noBid}
          </p>
        ) : (
          <ul aria-label={text.subtitle(reveal.round)} className="grid grid-cols-2 gap-2.5">
            {reveal.cards.map((card, i) => (
              <li key={card.athleteId}>
                <RevealCard card={card} revealed={i < shown} />
              </li>
            ))}
          </ul>
        )}
        {!done && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShown((n) => n + 1)}
              className={GAME_ACTION_BUTTON}
            >
              {text.revealNext}
            </button>
            <button
              type="button"
              onClick={() => setShown(reveal.cards.length)}
              className={GAME_OUTLINE_BUTTON}
            >
              {text.revealAll}
            </button>
          </div>
        )}
        {done && (
          <>
            <section aria-labelledby="reveal-tally" className="flex flex-col gap-2.5">
              <h2
                id="reveal-tally"
                className="font-game text-2xl leading-none font-black uppercase"
              >
                {text.tally}
              </h2>
              <dl className="grid grid-cols-3 gap-2">
                <Figure label={text.tallyWon} value={text.ratio(tally.won, tally.placed)} />
                <Figure label={text.tallyAthletes} value={String(tally.athletes)} />
                <Figure label={text.tallyLeft} value={String(tally.left)} gold />
              </dl>
            </section>
            <button
              type="button"
              onClick={() => {
                setStep("all");
                window.scrollTo(0, 0);
              }}
              className="inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4"
            >
              {text.seeAll}
            </button>
            <SafeForm action={leaveRoundRevealAction} className="flex flex-col gap-2">
              <input type="hidden" name="league" value={leagueId} />
              <input type="hidden" name="round" value={reveal.round} />
              <SubmitButton pendingLabel={text.backingToMercato} className={GAME_ACTION_BUTTON}>
                {text.backToMercato}
              </SubmitButton>
            </SafeForm>
          </>
        )}
      </div>
    </section>
  );
}
