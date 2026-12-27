"use client";

import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import type { NewAnimal } from "@/application/new-animals";
import { figureOf } from "@/components/game/figure-outfit";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { PlayerFigure } from "@/components/game/player-figure";
import type { Animal } from "@/domain/band";
import type { Outfit } from "@/domain/outfit";
import { cn } from "@/lib/utils";

const text = messages.animalUnlock;

/**
 * « Le kangourou est à toi » (#2586, mockup boards/2580/Debloque): full screen at the first visit
 * of the profile after a first point in a family, all the new animals on one screen. « Le porter »
 * dresses the player, « Garder » keeps the current animal; both close it for good.
 */
export function AnimalUnlock({
  animals,
  outfit,
  owned,
  wear,
  keep,
}: {
  animals: NewAnimal[];
  outfit: Outfit;
  /** How many of the seven animals the player owns, the hare included. */
  owned: number;
  wear: (animal: Animal, shown: Animal[]) => Promise<{ error?: ErrorCode }>;
  keep: (shown: Animal[]) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Animal | null>(null);
  const [pending, setPending] = useState<"wear" | "keep" | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [closed, setClosed] = useState<{ worn: Animal | null } | null>(null);
  const primary = useRef<HTMLButtonElement>(null);

  const shown = animals.map((a) => a.animal);
  const open = !closed && animals.length > 0;
  useEffect(() => {
    if (open) primary.current?.focus();
  }, [open]);

  if (closed?.worn) {
    return (
      <p role="status" className="rounded-card bg-muted p-4 font-semibold">
        {text.worn(closed.worn)}
      </p>
    );
  }
  if (!open) return null;
  const chosen = animals.find((a) => a.animal === picked) ?? animals[0]!;

  const dress = async () => {
    setPending("wear");
    setError(null);
    try {
      const result = await wear(chosen.animal, shown);
      if (result.error) setError(result.error);
      else setClosed({ worn: chosen.animal });
    } finally {
      setPending(null);
    }
  };
  const dismiss = async () => {
    setPending("keep");
    try {
      await keep(shown);
    } finally {
      setClosed({ worn: null });
    }
  };
  const reason = (a: NewAnimal) => text.reason(a.animal, a.discipline, a.gender);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="animal-unlock"
      className="fixed inset-0 z-50 overflow-y-auto bg-game-page text-game-ink"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) void dismiss();
      }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col">
        <div
          className="flex flex-1 items-end justify-center pt-6"
          style={{
            backgroundImage: "radial-gradient(circle at 50% 60%, #0b4a94 0%, #052b5c 75%)",
          }}
        >
          <PlayerFigure
            outfit={figureOf({ ...outfit, animal: chosen.animal })}
            size={220}
            className="motion-safe:animate-trophy-pop"
          />
        </div>
        <div className="relative -mt-5 flex flex-col gap-3 rounded-t-[20px] bg-game-card px-4 py-6 text-center">
          <h2
            id="animal-unlock"
            className="font-game text-4xl leading-none font-black text-balance uppercase"
          >
            {text.title(shown)}
          </h2>
          {animals.length === 1 ? (
            <p>{reason(chosen)}</p>
          ) : (
            <fieldset disabled={pending !== null} className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 w-full font-semibold">{text.choose}</legend>
              {animals.map((a) => (
                <button
                  key={a.animal}
                  type="button"
                  aria-pressed={a === chosen}
                  onClick={() => setPicked(a.animal)}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-3 py-2 text-left focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
                    a === chosen ? "border-game-gold bg-game-inset" : "border-game-line",
                  )}
                >
                  <PlayerFigure
                    outfit={figureOf({ ...outfit, animal: a.animal })}
                    view="head"
                    size={44}
                    decorative
                  />
                  <span className="min-w-0">
                    <strong className="block">{messages.band.animals[a.animal]}</strong>
                    <span className="text-sm text-game-ink-soft">{reason(a)}</span>
                  </span>
                </button>
              ))}
            </fieldset>
          )}
          <p className="text-sm text-game-ink-soft">{text.count(owned)}</p>
          {error && (
            <p role="alert" className="text-sm font-semibold text-game-alert-text">
              {messages.errors[error]}
            </p>
          )}
          <button
            ref={primary}
            type="button"
            disabled={pending !== null}
            className={GAME_ACTION_BUTTON}
            onClick={() => void dress()}
          >
            {pending === "wear" ? text.wearing : text.wear}
          </button>
          <button
            type="button"
            disabled={pending !== null}
            className={GAME_OUTLINE_BUTTON}
            onClick={() => void dismiss()}
          >
            {pending === "keep" ? text.wearing : text.keep(outfit.animal)}
          </button>
        </div>
      </div>
    </div>
  );
}
