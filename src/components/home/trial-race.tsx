"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { GOLD_POINTS } from "@/components/game/gold-points";
import { PAGE_TITLE } from "@/components/game/section-title";
import { Singlet } from "@/components/game/singlet";
import type { ScoringRules } from "@/domain/scoring";
import {
  scoreTrial,
  shuffledFinish,
  togglePick,
  trialVerdict,
  type TrialLaneOutcome,
} from "@/domain/trial-race";
import { cn } from "@/lib/utils";

const text = messages.trialRace;

/** How long the race lasts, the slowest athlete included (the 5th crosses the line at 2.95 s). */
const RACE_MS = 3200;
/** The time of each place to the line: the winner first. */
const RUN_SECONDS = [2.15, 2.35, 2.55, 2.75, 2.95];
const MEDAL = [
  "border-b-game-medal-gold",
  "border-b-game-medal-silver",
  "border-b-game-medal-bronze",
];
/** The finish line: black and white squares. */
const CHECKERED = {
  backgroundImage: "repeating-conic-gradient(var(--game-finish) 0 25%, var(--game-lane) 0 50%)",
  backgroundSize: "8px 8px",
};

type Phase = "pick" | "running" | "done";

const reducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The trial race of the visitor's home (#2101, boards/2101): five lanes of a women's 100 m. Tap a
 * lane to give the 1st, then the 2nd, then the 3rd place; tap it again to take it back. « Donner le
 * départ » draws the finish at random, the singlets run to the line, then the points of the scale
 * in force and why. Everything stays on the phone: no request, nothing saved, no real point.
 * Without motion (`prefers-reduced-motion`), the result shows at once.
 */
export function TrialRace({
  rules,
  playHref,
  random = Math.random,
}: {
  /** The scale in force (`loadScale`), never fixed figures. */
  rules: ScoringRules;
  /** Where « Faire mon premier prono » leads. */
  playHref: string;
  /** The draw of the finish; a story or a test can fix it. */
  random?: () => number;
}) {
  const [picks, setPicks] = useState<number[]>([]);
  const [finish, setFinish] = useState<number[] | null>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const firstLane = useRef<HTMLButtonElement>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const score = phase === "done" && finish ? scoreTrial(picks, finish, rules) : null;
  const perfectPoints = 3 * rules.exactSlot + rules.perfectPodium;

  // The start button is gone once the race is over: the result takes the focus it held.
  useEffect(() => {
    if (phase !== "done") return;
    const active = document.activeElement;
    if (!active || active === document.body) status.current?.focus();
  }, [phase]);

  function start() {
    setFinish(shuffledFinish(random));
    if (reducedMotion()) {
      setPhase("done");
      return;
    }
    setPhase("running");
    timer.current = setTimeout(() => setPhase("done"), RACE_MS);
  }

  function again() {
    setPicks([]);
    setFinish(null);
    setPhase("pick");
    firstLane.current?.focus();
  }

  const outcomeText = (outcome: TrialLaneOutcome | undefined) =>
    outcome === "exact"
      ? text.outcome.exact(rules.exactSlot)
      : outcome === "on_podium"
        ? text.outcome.on_podium(rules.wrongPlace)
        : outcome === "off_podium"
          ? text.outcome.off_podium
          : "";

  const verdict = score ? text.verdict[trialVerdict(score, rules)] : "";
  const detail = score ? text.detail(score.exact, score.onPodium, perfectPoints) : "";

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label={text.label} className="-mx-4 flex flex-col bg-game-tartan">
        {text.athletes.map((athlete, lane) => {
          const slot = picks.indexOf(lane);
          const picked = slot >= 0;
          const rank = finish?.[lane] ?? 0;
          const moved = phase !== "pick";
          const outcome = score?.lanes[lane];
          const label =
            phase === "done"
              ? text.lane.finished(athlete.name, rank, outcomeText(outcome))
              : picked
                ? text.lane.picked(athlete.name, athlete.countryName, slot + 1)
                : picks.length < 3
                  ? text.lane.pick(athlete.name, athlete.countryName, picks.length + 1)
                  : text.lane.full(athlete.name, athlete.countryName);
          return (
            <li key={athlete.name} className="border-b-2 border-game-lane/50 last:border-b-0">
              <button
                ref={lane === 0 ? firstLane : undefined}
                type="button"
                aria-label={label}
                aria-pressed={phase === "pick" ? picked : undefined}
                aria-disabled={phase === "pick" && !picked && picks.length >= 3 ? true : undefined}
                disabled={phase !== "pick"}
                onClick={() => setPicks((p) => togglePick(p, lane))}
                className="relative flex h-[70px] w-full items-center text-left text-white focus-visible:z-10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-game-gold"
              >
                {/* The finish line, then the singlet that runs to it. */}
                <span aria-hidden className="absolute inset-y-0 right-14 w-2" style={CHECKERED} />
                <span
                  aria-hidden
                  data-runner
                  className="absolute top-1/2 -translate-y-1/2 transition-[left] ease-in motion-reduce:transition-none"
                  style={{
                    left: moved ? "calc(100% - 3.25rem)" : "1rem",
                    transitionDuration: moved ? `${RUN_SECONDS[rank - 1] ?? 3}s` : "0s",
                  }}
                >
                  <Singlet country={athlete.country} size={40} />
                </span>
                {phase === "done" && (
                  <span
                    aria-hidden
                    className="w-16 shrink-0 pl-4 font-game text-3xl font-black leading-none"
                  >
                    {text.place(rank)}
                  </span>
                )}
                <span
                  aria-hidden
                  className={cn(
                    "flex min-w-0 flex-1 flex-col pr-2",
                    phase !== "done" && "pl-[4.75rem]",
                    phase === "running" && "opacity-40",
                  )}
                >
                  <span className="truncate font-game text-2xl font-black uppercase leading-none">
                    {athlete.name}
                  </span>
                  <span className="text-[13px] leading-tight text-white/90">
                    {phase === "done" && outcome ? outcomeText(outcome) : athlete.countryName}
                  </span>
                </span>
                <span
                  aria-hidden
                  className="mr-[4.75rem] flex size-10 shrink-0 items-center justify-center"
                >
                  {picked ? (
                    <span
                      className={cn(
                        "flex size-9 items-center justify-center rounded-md border-b-4 bg-white font-game text-2xl font-black text-game-bib-ink",
                        MEDAL[slot],
                      )}
                    >
                      {slot + 1}
                    </span>
                  ) : (
                    phase === "pick" &&
                    picks.length < 3 && (
                      <span className="flex size-9 items-center justify-center rounded-full border-2 border-dashed border-white text-xl font-bold">
                        +
                      </span>
                    )
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div
        ref={status}
        tabIndex={-1}
        role="status"
        className="flex flex-col gap-2 focus-visible:outline-none"
      >
        {score ? (
          <>
            <p className="flex items-center gap-3">
              <span className={cn("font-game text-4xl font-black leading-tight", GOLD_POINTS)}>
                {messages.format.pts(score.points)}
              </span>
              <span className={`${PAGE_TITLE} text-2xl`}>{verdict}</span>
            </p>
            <p className="text-[15px] leading-snug text-game-ink">{detail}</p>
          </>
        ) : (
          <p className={`${PAGE_TITLE} text-2xl`}>
            {phase === "running"
              ? text.running
              : picks.length === 3
                ? text.ready
                : text.ask(picks.length + 1)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2.5">
        {phase === "pick" && picks.length === 3 && (
          <button type="button" onClick={start} className={GAME_ACTION_BUTTON}>
            {text.start}
          </button>
        )}
        {phase !== "running" && (
          <Link
            href={playHref}
            className={
              phase === "done" ? `${GAME_ACTION_BUTTON} font-game uppercase` : GAME_OUTLINE_BUTTON
            }
          >
            {messages.visitorHome.play}
          </Link>
        )}
        {phase === "done" && (
          <button type="button" onClick={again} className={GAME_OUTLINE_BUTTON}>
            {text.again}
          </button>
        )}
        <p className="text-center text-[13px] text-game-ink-soft">{messages.visitorHome.free}</p>
      </div>
    </div>
  );
}
