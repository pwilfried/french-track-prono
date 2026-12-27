"use client";

import Link from "next/link";
import { useActionState, useState, useSyncExternalStore } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import { BIB_BAND } from "@/components/game/bib";
import { figureOf } from "@/components/game/figure-outfit";
import { ChevronLeft, Lock } from "@/components/game/icons";
import { PlayerFigure } from "@/components/game/player-figure";
import { PAGE_TITLE } from "@/components/game/section-title";
import { segmentSurface } from "@/components/ui/view-tabs";
import { ANIMALS } from "@/domain/band";
import { BIB_COLORS, validateBib, type BibColor } from "@/domain/bib";
import {
  ACCESSORIES,
  SINGLET_PATTERNS,
  canWear,
  dyeSinglet,
  ownedWith,
  randomOutfit,
  validateOutfit,
  withPattern,
  type Outfit,
  type OutfitUnlocks,
} from "@/domain/outfit";
import { cn } from "@/lib/utils";

const text = messages.outfit;

/** The last outfit saved from this page, and why the last try was refused. */
export type OutfitEditorState = { saved?: Outfit; error?: ErrorCode };

const TABS = ["singlet", "animal", "number", "accessory"] as const;
type Tab = (typeof TABS)[number];

const KEYS = ["animal", "pattern", "color", "patternColor", "number", "accessory"] as const;
const same = (a: Outfit, b: Outfit) => KEYS.every((key) => a[key] === b[key]);

/*
 * The choice not yet saved is kept in the browser tab: leaving the page by any way (a link, the
 * back gesture, a reload) loses nothing, and coming back says so.
 */
const draftKey = (userId: string) => `outfit-draft:${userId}`;

function readDraft(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeDraft(key: string, draft: Outfit | null) {
  try {
    if (draft) window.sessionStorage.setItem(key, JSON.stringify(draft));
    else window.sessionStorage.removeItem(key);
  } catch {
    // No storage (a private window): the choice lives as long as the page.
  }
}

/** A kept choice, only if it is still a valid outfit that the player may wear. */
function parseDraft(stored: string | null, owned: OutfitUnlocks): Outfit | null {
  if (!stored) return null;
  try {
    const draft = JSON.parse(stored) as Record<keyof Outfit, unknown>;
    const result = validateOutfit({
      animal: String(draft.animal),
      pattern: String(draft.pattern),
      color: String(draft.color),
      patternColor: String(draft.patternColor),
      number: String(draft.number),
      accessory: String(draft.accessory),
    });
    return result.ok && canWear(result.outfit, owned) ? result.outfit : null;
  } catch {
    return null;
  }
}

const noChange = () => () => {};

const FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold";
const TILE = cn(
  "relative flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-2xl border-2 px-0.5 py-2 text-xs font-bold text-game-ink",
  FOCUS,
);
const tileSurface = (selected: boolean) =>
  selected
    ? "border-game-night bg-game-highlight dark:border-game-gold dark:bg-game-inset"
    : "border-game-edge bg-game-inset";

export function OutfitEditor({
  userId,
  saved: stored,
  unlocks,
  save,
  initialTab = "singlet",
}: {
  userId: string;
  /** The outfit as stored when the page was read. */
  saved: Outfit;
  unlocks: OutfitUnlocks;
  /** The server action; a story passes a stand-in. */
  save: (state: OutfitEditorState, data: FormData) => Promise<OutfitEditorState>;
  initialTab?: Tab;
}) {
  const key = draftKey(userId);
  const [state, action] = useActionState<OutfitEditorState, FormData>(async (previous, data) => {
    const next = await save(previous, data);
    // Saved: nothing left to keep, unless the player chose something else meanwhile.
    const kept = parseDraft(readDraft(key), ownedWith(unlocks, next.saved ?? stored));
    if (!next.error && next.saved && kept && same(kept, next.saved)) writeDraft(key, null);
    return next;
  }, {});
  const saved = state.saved ?? stored;
  const owned = ownedWith(unlocks, saved);

  const draft = useSyncExternalStore(
    noChange,
    () => readDraft(key),
    () => null,
  );
  const [choice, setChoice] = useState<Outfit | null>(null);
  const outfit = choice ?? parseDraft(draft, owned) ?? saved;
  const dirty = !same(outfit, saved);
  const restored = choice === null && dirty;

  const [tab, setTab] = useState<Tab>(initialTab);
  const [hint, setHint] = useState<string | null>(null);
  // While a number is being typed (or wrong), the athlete keeps the last valid one.
  const [typed, setTyped] = useState<string | null>(null);
  const number = typed ?? String(outfit.number);
  const numberError = validateBib(number, outfit.color).ok
    ? null
    : messages.errors.BIB_NUMBER_INVALID;

  const choose = (next: Outfit) => {
    setChoice(next);
    writeDraft(key, same(next, saved) ? null : next);
  };

  const openTab = (next: Tab) => {
    setTab(next);
    setHint(null);
  };

  return (
    <form action={action} noValidate className="flex flex-1 flex-col">
      {KEYS.map((field) => (
        <input
          key={field}
          type="hidden"
          name={field}
          value={field === "number" ? number : outfit[field]}
        />
      ))}

      <div className="relative overflow-hidden bg-game-night text-white md:rounded-b-3xl">
        <Track />
        <header className="relative flex items-center gap-1 px-2 pt-3">
          <Link
            href="/profil"
            aria-label={text.back}
            className={cn("inline-flex size-11 shrink-0 items-center justify-center", FOCUS)}
          >
            <ChevronLeft className="size-6" />
          </Link>
          <h1 className={cn(PAGE_TITLE, "min-w-0 flex-1")}>{text.title}</h1>
          <button
            type="button"
            onClick={() => {
              setTyped(null);
              choose(randomOutfit(owned, outfit.number));
            }}
            className={cn(
              "mr-2 inline-flex min-h-11 shrink-0 items-center rounded-xl border-2 border-white/50 px-3 text-sm font-bold",
              FOCUS,
            )}
          >
            {text.random}
          </button>
        </header>
        <div className="relative flex justify-center pt-4">
          <PlayerFigure outfit={figureOf(outfit)} size={168} />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 bg-game-card px-4 py-4 text-game-ink">
        <div
          role="tablist"
          aria-label={text.tabsLabel}
          className="grid grid-cols-[1fr_1fr_1fr_1.2fr] gap-1 rounded-xl bg-game-inset p-1"
        >
          {TABS.map((id, index) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`outfit-tab-${id}`}
              aria-controls="outfit-panel"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => openTab(id)}
              onKeyDown={(event) => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
                if (!step) return;
                event.preventDefault();
                const next = TABS[(index + step + TABS.length) % TABS.length];
                openTab(next);
                document.getElementById(`outfit-tab-${next}`)?.focus();
              }}
              className={cn(
                "min-h-11 min-w-0 px-0.5 text-[13px] font-bold",
                segmentSurface(tab === id),
                FOCUS,
              )}
            >
              {text.tabs[id]}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id="outfit-panel"
          aria-labelledby={`outfit-tab-${tab}`}
          className="flex flex-col gap-4"
        >
          {tab === "singlet" && (
            <>
              <div role="group" aria-label={text.patternsLabel} className="grid grid-cols-4 gap-2">
                {SINGLET_PATTERNS.map((pattern) => (
                  <button
                    key={pattern}
                    type="button"
                    aria-pressed={outfit.pattern === pattern}
                    onClick={() => choose(withPattern(outfit, pattern, () => 0))}
                    className={cn(TILE, tileSurface(outfit.pattern === pattern))}
                  >
                    <PlayerFigure
                      outfit={figureOf(withPattern(outfit, pattern, () => 0))}
                      view="shirt"
                      size={52}
                      decorative
                    />
                    {text.patterns[pattern]}
                  </button>
                ))}
              </div>
              <Swatches
                label={text.color}
                chosen={outfit.color}
                onChoose={(color) => choose(dyeSinglet(outfit, "color", color))}
              />
              {outfit.pattern !== "plain" && (
                <Swatches
                  label={text.patternColor}
                  chosen={outfit.patternColor}
                  onChoose={(color) => choose(dyeSinglet(outfit, "patternColor", color))}
                />
              )}
              <p className="text-sm text-game-ink-soft">{text.combinations}</p>
            </>
          )}

          {tab === "animal" && (
            <>
              <div className="grid grid-cols-4 gap-2">
                {ANIMALS.map((animal) => {
                  const won = animal === "lievre" || owned.animals.includes(animal);
                  const name = messages.band.animals[animal];
                  return (
                    <Choice
                      key={animal}
                      outfit={{ ...outfit, animal }}
                      name={name}
                      lockedName={won ? null : text.lockedAnimal(name)}
                      selected={outfit.animal === animal}
                      onClick={() => {
                        if (won) {
                          setHint(null);
                          choose({ ...outfit, animal });
                        } else setHint(text.howToAnimal(name, messages.band.families[animal]));
                      }}
                    />
                  );
                })}
              </div>
              <p role="status" className="text-sm text-game-ink-soft">
                {hint ?? text.animalsHint}
              </p>
            </>
          )}

          {tab === "number" && (
            <div className="flex flex-col gap-2">
              <label htmlFor="outfit-number" className="text-sm font-bold">
                {messages.bib.numberLabel}
              </label>
              <input
                id="outfit-number"
                value={number}
                onChange={(event) => {
                  const value = event.target.value;
                  setTyped(value);
                  const valid = validateBib(value, outfit.color);
                  if (valid.ok) choose({ ...outfit, number: valid.bib.number });
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                autoComplete="off"
                aria-invalid={numberError ? true : undefined}
                aria-describedby="outfit-number-hint"
                className={cn(
                  "min-h-12 rounded-xl border-2 border-game-edge-strong bg-game-inset px-3 font-game text-2xl font-black tabular-nums",
                  FOCUS,
                )}
              />
              <p id="outfit-number-hint" className="text-sm text-game-ink-soft">
                {messages.bib.numberHint}
              </p>
            </div>
          )}

          {tab === "accessory" && (
            <>
              <div className="grid grid-cols-4 gap-2">
                {ACCESSORIES.map((accessory) => {
                  const won = accessory !== "laurel" || owned.laurel;
                  return (
                    <Choice
                      key={accessory}
                      outfit={{ ...outfit, accessory }}
                      name={text.accessories[accessory]}
                      lockedName={won ? null : text.lockedLaurel}
                      selected={outfit.accessory === accessory}
                      onClick={() => {
                        if (won) {
                          setHint(null);
                          choose({ ...outfit, accessory });
                        } else setHint(text.howToLaurel);
                      }}
                    />
                  );
                })}
              </div>
              <p role="status" className="text-sm text-game-ink-soft">
                {hint ?? (owned.laurel ? "" : text.howToLaurel)}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 flex flex-col gap-2 border-t border-game-edge bg-game-card px-4 pb-3 pt-2 text-game-ink md:bottom-0">
        {(numberError ?? (state.error && messages.errors[state.error])) ? (
          <p role="alert" className="text-sm font-semibold text-game-alert-text">
            {numberError ?? (state.error && messages.errors[state.error])}
          </p>
        ) : restored ? (
          <p className="flex flex-wrap items-center justify-between gap-x-3 text-sm font-semibold">
            {text.restored}
            <button
              type="button"
              onClick={() => choose(saved)}
              className={cn("min-h-11 font-bold underline underline-offset-4", FOCUS)}
            >
              {text.discard}
            </button>
          </p>
        ) : dirty ? (
          <p className="text-sm font-semibold">{text.unsaved}</p>
        ) : state.saved ? (
          <p role="status" className="text-sm font-semibold text-game-win-text">
            {text.saved}
          </p>
        ) : null}
        <div className="flex items-center gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <PlayerFigure outfit={figureOf(outfit)} view="head" size={48} />
            <span className="w-20 text-xs text-game-ink-soft">{text.seenAs}</span>
          </div>
          <SubmitButton
            pendingLabel={text.saving}
            variant="game"
            disabled={Boolean(numberError)}
            className="min-w-0 flex-1 text-base"
          >
            {text.save}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

/** A tile with the player's head wearing the choice; a part not won yet is grey, with a padlock. */
function Choice({
  outfit,
  name,
  lockedName,
  selected,
  onClick,
}: {
  outfit: Outfit;
  name: string;
  /** Set when the part is not won: what a screen reader says. */
  lockedName: string | null;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={lockedName ?? undefined}
      data-locked={lockedName ? true : undefined}
      onClick={onClick}
      className={cn(TILE, tileSurface(selected))}
    >
      <PlayerFigure
        outfit={figureOf(outfit)}
        view="head"
        size={52}
        decorative
        className={lockedName ? "opacity-50 grayscale" : ""}
      />
      <span className="leading-tight tracking-tight">{name}</span>
      {/* In the corner: the longest names need the whole width of the tile at 320 px. */}
      {lockedName && <Lock className="absolute top-1 right-1 size-3.5" />}
    </button>
  );
}

/** The six colours of a singlet. */
function Swatches({
  label,
  chosen,
  onChoose,
}: {
  label: string;
  chosen: BibColor;
  onChoose: (color: BibColor) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <span aria-hidden="true" className="text-sm font-bold">
        {label}
      </span>
      <div className="grid grid-cols-6 gap-2">
        {BIB_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={messages.bib.colors[color]}
            aria-pressed={chosen === color}
            onClick={() => onChoose(color)}
            className={cn(
              "aspect-square min-h-11 rounded-xl border-2 border-game-bib-ink/20 aria-pressed:ring-4 aria-pressed:ring-game-night dark:aria-pressed:ring-game-gold",
              BIB_BAND[color],
              "focus-visible:outline-none focus-visible:outline-4 focus-visible:outline-game-gold focus-visible:outline-solid",
            )}
          />
        ))}
      </div>
    </div>
  );
}

/** The stadium behind the athlete: the crowd, then the lanes of the track. Decorative. */
function Track() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 390 300"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full"
    >
      {Array.from({ length: 52 }, (_, i) => (
        <circle
          key={i}
          cx={(i % 26) * 15 + (i < 26 ? 4 : 11)}
          cy={i < 26 ? 96 : 112}
          r="3.4"
          fill={i % 7 === 3 ? "#B9774A" : "#3A679F"}
        />
      ))}
      <rect y="126" width="390" height="24" fill="var(--color-brand, #0A4595)" />
      <rect y="148" width="390" height="8" fill="var(--game-win)" />
      <rect y="156" width="390" height="144" fill="var(--game-tartan)" />
      {[-150, -60, 30, 120, 210].map((x) => (
        <path
          key={x}
          d={`M${195 + x * 0.45} 156 L${195 + x * 1.5} 300`}
          stroke="#FFFFFF"
          strokeWidth="2.5"
          opacity="0.85"
        />
      ))}
    </svg>
  );
}
