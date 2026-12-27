"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { BIB_COLORS, DEFAULT_BIB, validateBib } from "@/domain/bib";
import { dyeSinglet, type Outfit } from "@/domain/outfit";
import { BIB_BAND } from "@/components/game/bib";
import { FigurePreview } from "@/components/profile/figure-preview";

import { Field } from "./field";

const validNumber = (text: string): number | null => {
  const result = validateBib(text, DEFAULT_BIB.color);
  return result.ok ? result.bib.number : null;
};

/**
 * The bib of a newcomer (#537): the number on the numeric keypad and the colour of the singlet,
 * shown on their athlete. Sends `bibNumber`, `bibColor`, `pattern` and `patternColor`.
 */
export function BibPicker({
  drawn,
  number: sentNumber,
  numberError,
  colorError,
}: {
  /** The outfit drawn for them, with what they changed when the form came back. */
  drawn: Outfit;
  /** The number as last sent, as typed. */
  number: string;
  numberError?: string;
  colorError?: string;
}) {
  const [number, setNumber] = useState(sentNumber);
  // While the number is being typed (or wrong), the preview keeps the last valid one.
  const [outfit, setOutfit] = useState(() => ({
    ...drawn,
    number: validNumber(sentNumber) ?? drawn.number,
  }));

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">
        {messages.bib.legend}
      </legend>
      <div className="flex justify-center" aria-live="polite">
        <FigurePreview outfit={outfit} />
      </div>
      <input type="hidden" name="pattern" value={outfit.pattern} />
      <input type="hidden" name="patternColor" value={outfit.patternColor} />
      <Field
        id="bibNumber"
        name="bibNumber"
        label={messages.bib.numberLabel}
        hint={messages.bib.numberHint}
        error={numberError}
        value={number}
        onChange={(event) => {
          setNumber(event.target.value);
          const valid = validNumber(event.target.value);
          if (valid !== null) setOutfit((o) => ({ ...o, number: valid }));
        }}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        autoComplete="off"
        className="font-display text-xl font-extrabold tabular-nums"
      />
      <div className="flex flex-col gap-2">
        <span id="bibColor-label" className="text-sm font-bold">
          {messages.bib.colorLabel}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="bibColor-label"
          aria-describedby={colorError ? "bibColor-error" : undefined}
          className="grid grid-cols-6 gap-2"
        >
          {BIB_COLORS.map((code) => (
            <label key={code} className="cursor-pointer">
              <input
                type="radio"
                name="bibColor"
                value={code}
                checked={outfit.color === code}
                onChange={() => setOutfit((o) => dyeSinglet(o, "color", code))}
                aria-label={messages.bib.colors[code]}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`block aspect-square min-h-11 rounded-xl border-2 border-game-bib-ink/20 ${BIB_BAND[code]} peer-checked:ring-4 peer-checked:ring-primary peer-checked:ring-offset-2 peer-checked:ring-offset-background peer-focus-visible:ring-4 peer-focus-visible:ring-ring`}
              />
            </label>
          ))}
        </div>
        {colorError ? (
          <p id="bibColor-error" role="alert" className="text-sm font-semibold text-accent-text">
            {colorError}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
