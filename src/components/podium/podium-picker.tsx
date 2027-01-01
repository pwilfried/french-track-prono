"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Help, Info } from "@/components/game/icons";
import type { Entry } from "@/domain/event";
import {
  emptyDraft,
  keepListed,
  nextEmptyStep,
  OTHER_ATHLETE,
  placeAthlete,
  removeStep,
  stepOf,
  type PodiumDraft,
  type Step,
} from "@/domain/podium-draft";
import { cn } from "@/lib/utils";

import { BottomSheet } from "../ui/bottom-sheet";

const KEY = { 1: "first", 2: "second", 3: "third" } as const;
// Display order: second on the left, winner in the middle, third on the right.
const DISPLAY: Step[] = [2, 1, 3];
// The white steps on the tartan (game direction): a gold, silver or bronze edge and a height each.
const STEP_BLOCK = {
  1: "h-[124px] border-game-medal-gold text-[56px]",
  2: "h-[92px] border-game-medal-silver text-[46px]",
  3: "h-[74px] border-game-medal-bronze text-[42px]",
} as const;
// The pastille of the rank on a picked athlete.
const RANK_PASTILLE = {
  1: "bg-game-medal-gold text-game-night",
  2: "bg-game-medal-silver text-game-night",
  3: "bg-game-medal-bronze text-white",
} as const;
// The step being filled: a solid 3 px gold ring set off from the step by the tartan, so it shows
// on every step (WCAG 1.4.11: gold on the tartan is above 3:1).
const ACTIVE_STEP = "ring-3 ring-game-gold ring-offset-2 ring-offset-game-tartan";
// Keyboard focus: a white outline around the whole button, never the gold of the selection.
const FOCUS =
  "focus-visible:outline-3 focus-visible:outline-game-lane focus-visible:outline-offset-4";
// The focus on the page (cream or night): the ink of the page.
const FOCUS_PAGE =
  "focus-visible:outline-3 focus-visible:outline-game-ink focus-visible:outline-offset-2";

/** An athlete to choose; with odds, also his odds and PR (« autre athlète » is one of them). */
export type PickerAthlete = Entry & { odds?: number | null; personalBest?: string | null };

/**
 * Compose a podium by tapping: athletes go on the selected step (by default the first empty one),
 * a placed athlete is removed by tapping it again, a step is selected by tapping it. No drag and
 * drop. Hidden inputs `first`, `second`, `third` carry the podium in a form.
 */
export function PodiumPicker({
  athletes,
  initialDraft = emptyDraft(),
  error,
  disabled = false,
  onChange,
  title = messages.picker.podium,
  helpHref,
  help,
  oddsPay = true,
  athleteHref,
  onOpenAthlete,
  names,
}: {
  athletes: PickerAthlete[];
  initialDraft?: PodiumDraft;
  error?: string;
  disabled?: boolean;
  onChange?: (draft: PodiumDraft) => void;
  /** Heading above the steps ("Ton podium" by default). */
  title?: string;
  /** Where the « ? » button next to the heading leads (the rules). */
  helpHref?: string;
  /**
   * The rules to show over the page (#703): « Règles » then opens them in a sheet instead of
   * leaving, so the podium being built stays; `helpHref` remains the link without JavaScript.
   */
  help?: ReactNode;
  /** False when the odds are switched off in the scale: no line says they multiply the points. */
  oddsPay?: boolean;
  /** The page of an athlete (#336): each athlete then gets a « Fiche » link. */
  athleteHref?: (athlete: PickerAthlete) => string;
  /** Called when the player opens an athlete's page, before leaving (#699). */
  onOpenAthlete?: () => void;
  /** The names by id for a podium shown read only, when an athlete of it is no longer listed (#3050). */
  names?: Record<string, string>;
}) {
  const [placed, setPlaced] = useState(initialDraft);
  // The list may change while the page is open (odds, forfeit): a step whose athlete left is empty
  // and to fill again (#3064). Read only, the podium stays as it was.
  const draft = disabled
    ? placed
    : keepListed(
        placed,
        athletes.map((a) => a.athleteId),
      );
  const [helpOpen, setHelpOpen] = useState(false);
  const helpButton = useRef<HTMLAnchorElement>(null);
  const closeHelp = () => {
    setHelpOpen(false);
    helpButton.current?.focus();
  };
  const [selected, setSelected] = useState<Step | null>(null);
  const active = selected ?? nextEmptyStep(draft);
  const nameOf = (id: string | null) => athletes.find((a) => a.athleteId === id) ?? null;

  const update = (next: PodiumDraft) => {
    setPlaced(next);
    setSelected(null);
    onChange?.(next);
  };

  const tapAthlete = (athleteId: string) => {
    const placedOn = stepOf(draft, athleteId);
    if (placedOn !== null && selected === null) return update(removeStep(draft, placedOn));
    if (active === null) return;
    update(placeAthlete(draft, active, athleteId));
  };

  const complete = nextEmptyStep(draft) === null;
  const withOdds = athletes.some((a) => a.odds != null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 px-4">
        <h2 className="font-game text-[28px] leading-none font-black uppercase">{title}</h2>
        {helpHref && (
          <a
            ref={helpButton}
            href={helpHref}
            aria-label={messages.rules.helpLabel}
            aria-haspopup={help ? "dialog" : undefined}
            aria-expanded={help ? helpOpen : undefined}
            onClick={
              help
                ? (event) => {
                    event.preventDefault();
                    setHelpOpen(true);
                  }
                : undefined
            }
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-game-edge-strong px-3.5 text-sm font-extrabold",
              FOCUS_PAGE,
            )}
          >
            <Help className="size-4" />
            {messages.rules.help}
          </a>
        )}
      </div>
      {helpHref && help && (
        <BottomSheet open={helpOpen} onClose={closeHelp} title={messages.rules.title}>
          <div className="flex flex-col gap-5 leading-relaxed">
            {help}
            <Link
              href={helpHref}
              className="inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4"
            >
              {messages.rules.allRules}
            </Link>
          </div>
        </BottomSheet>
      )}
      <div className="grid grid-cols-3 items-end gap-2 bg-game-tartan px-3 pt-[18px]">
        {DISPLAY.map((step) => {
          const id = draft[KEY[step]];
          const left = id === null ? undefined : names?.[id];
          const athlete =
            nameOf(id) ?? (id && left ? { athleteId: id, name: left, countryCode: null } : null);
          return (
            <button
              key={step}
              type="button"
              disabled={disabled}
              aria-pressed={active === step}
              aria-label={messages.picker.stepLabel(step, athlete?.name ?? null)}
              onClick={() => setSelected(selected === step ? null : step)}
              className={cn(
                "flex min-w-0 flex-col items-center justify-end gap-1.5 text-center text-white",
                FOCUS,
              )}
            >
              {athlete ? (
                <>
                  <span className="line-clamp-2 text-sm leading-tight font-extrabold break-words hyphens-auto">
                    {athlete.name}
                  </span>
                  <span aria-hidden className="text-xs">
                    {athlete.athleteId === OTHER_ATHLETE ? "?" : athlete.countryCode}
                  </span>
                </>
              ) : (
                <span className="text-xs font-semibold">{messages.picker.emptyStep}</span>
              )}
              <span
                aria-hidden
                className={cn(
                  "flex w-full items-center justify-center rounded-t-md border-t-[6px] font-game font-black transition-shadow motion-reduce:transition-none",
                  STEP_BLOCK[step],
                  athlete
                    ? "bg-game-lane text-game-night"
                    : "border-dashed border-white/60 bg-white/25 text-white",
                  active === step && !disabled && ACTIVE_STEP,
                )}
              >
                {step}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="px-4 text-sm font-semibold text-game-alert-text">
          {error}
        </p>
      )}

      <h2 className="px-4 pt-2 font-game text-2xl leading-none font-black uppercase">
        {withOdds ? messages.picker.proposed : messages.picker.athletes}
      </h2>
      {withOdds && oddsPay && !disabled && (
        <p className="px-4 text-sm text-game-ink-soft">{messages.picker.oddsHint}</p>
      )}
      <ul className="flex flex-col gap-2 px-4">
        {athletes.map((athlete) => {
          const rank = stepOf(draft, athlete.athleteId);
          const other = athlete.athleteId === OTHER_ATHLETE;
          const label = messages.picker.athleteLabel(athlete.name, rank);
          return (
            <li key={athlete.athleteId} className="flex items-stretch gap-2">
              <button
                type="button"
                disabled={disabled}
                aria-label={
                  athlete.odds != null
                    ? `${label}, ${messages.picker.oddsLabel(athlete.odds)}`
                    : label
                }
                aria-pressed={rank !== null}
                onClick={() => tapAthlete(athlete.athleteId)}
                className={cn(
                  "flex min-h-[60px] min-w-0 flex-1 items-center gap-2.5 rounded-[14px] border-2 px-3 py-2 text-left",
                  FOCUS_PAGE,
                  rank !== null
                    ? "border-game-pick bg-game-picked"
                    : "border-transparent bg-game-card ring-1 ring-game-edge ring-inset",
                )}
              >
                <span
                  aria-hidden
                  className="w-10 shrink-0 rounded-md bg-game-inset py-0.5 text-center text-xs font-extrabold"
                >
                  {other ? "?" : athlete.countryCode}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold break-words">{athlete.name}</span>
                  {other ? (
                    <span className="block text-xs text-game-ink-soft">
                      {messages.picker.otherHint}
                    </span>
                  ) : (
                    (athlete.personalBest || athlete.seasonBest) && (
                      <span className="block text-xs text-game-ink-soft">
                        {athlete.personalBest && (
                          <MarkTag
                            tag={messages.picker.personalBestTag}
                            mark={athlete.personalBest}
                          />
                        )}
                        {athlete.personalBest && athlete.seasonBest && ", "}
                        {athlete.seasonBest && (
                          <MarkTag tag={messages.picker.seasonBestTag} mark={athlete.seasonBest} />
                        )}
                      </span>
                    )
                  )}
                </span>
                {athlete.odds != null && (
                  <span
                    aria-hidden
                    className="shrink-0 font-game text-lg font-extrabold tabular-nums"
                  >
                    {messages.picker.odds(athlete.odds)}
                  </span>
                )}
                {rank !== null ? (
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-[34px] shrink-0 place-items-center rounded-full font-game text-xl font-black",
                      RANK_PASTILLE[rank],
                    )}
                  >
                    {rank}
                  </span>
                ) : (
                  !disabled && (
                    <span
                      aria-hidden
                      className="shrink-0 rounded-full px-3 py-1.5 text-[13px] font-extrabold ring-[1.5px] ring-game-edge-strong ring-inset"
                    >
                      {messages.picker.choose}
                    </span>
                  )
                )}
              </button>
              {athleteHref && !other ? (
                <Link
                  href={athleteHref(athlete)}
                  onClick={onOpenAthlete}
                  aria-label={messages.picker.profileLabel(athlete.name)}
                  className={cn(
                    "grid w-12 shrink-0 place-items-center rounded-[14px] bg-game-card ring-1 ring-game-edge ring-inset",
                    FOCUS_PAGE,
                  )}
                >
                  <Info className="size-5" />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>

      {!disabled && (
        <p className="mx-4 rounded-2xl bg-game-inset px-3.5 py-3 text-sm text-game-ink-soft">
          {complete ? messages.picker.hintComplete : messages.picker.hint}
        </p>
      )}

      <input type="hidden" name="first" value={draft.first ?? ""} />
      <input type="hidden" name="second" value={draft.second ?? ""} />
      <input type="hidden" name="third" value={draft.third ?? ""} />
    </div>
  );
}

/** « SB 3:56.60 »: the tag small, the mark in Barlow Condensed. */
function MarkTag({ tag, mark }: { tag: string; mark: string }) {
  return (
    <span>
      {tag} <b className="font-game text-sm font-extrabold text-game-ink">{mark}</b>
    </span>
  );
}
