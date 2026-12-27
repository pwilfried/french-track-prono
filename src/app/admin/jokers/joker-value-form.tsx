"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import {
  isValuedManagerJoker,
  JOKER_SETTINGS,
  stepJokerValue,
  type ValuedJoker,
} from "@/domain/joker-values";
import { jokerExample } from "@/domain/league-jokers";
import { managerJokerExample } from "@/domain/manager-jokers";
import type { ScoringRules } from "@/domain/scoring";
import { cn } from "@/lib/utils";

import { setJokerValueAction } from "./actions";

const text = messages.leagueJokers.adminValue;
const STEP =
  "inline-flex size-12 shrink-0 items-center justify-center rounded-xl border border-border text-2xl font-bold disabled:opacity-40";

/**
 * The value of a joker (#1311, #2377, boards/1310 `Joker`): − and + within its bounds, what the card will
 * say, from which competition on, with an example. Once saved, « Annuler » puts the value back.
 */
export function JokerValueForm({
  joker,
  name,
  saved,
  rules,
  next,
}: {
  joker: ValuedJoker;
  /** The name on its card. */
  name: string;
  /** The value in force. */
  saved: number;
  /** The current scale, for the example. */
  rules: ScoringRules;
  /** The first competition the change counts for; null when none is planned. */
  next: { name: string; day: string } | null;
}) {
  const example = (worth: number) =>
    isValuedManagerJoker(joker)
      ? managerJokerExample(joker, worth)
      : jokerExample(joker, worth, rules);
  const { min, max } = JOKER_SETTINGS[joker];
  const [value, setValue] = useState(saved);
  const [undo, setUndo] = useState<number | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  const changed = value !== saved;

  const step = (direction: 1 | -1) => {
    setUndo(null);
    setError(null);
    setValue(stepJokerValue(joker, value, direction));
  };
  const save = (wanted: number, back: number | null) =>
    start(async () => {
      const result = await setJokerValueAction(joker, wanted);
      setError(result.error ?? null);
      if (result.error) return;
      setValue(wanted);
      setUndo(back);
    });

  return (
    <div
      role="group"
      aria-label={text.group(name)}
      className={cn(
        "flex flex-col gap-2 rounded-xl p-3",
        changed ? "bg-gold-soft text-gold-ink" : "bg-muted",
      )}
    >
      <p className="text-sm font-semibold">{text.range(joker, min, max)}</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={text.less(name)}
          disabled={pending || value <= min}
          onClick={() => step(-1)}
          className={STEP}
        >
          −
        </button>
        <span
          aria-live="polite"
          className="min-w-0 flex-1 text-center font-game text-4xl font-bold tabular-nums"
        >
          {text.value(joker, value)}
        </span>
        <button
          type="button"
          aria-label={text.more(name)}
          disabled={pending || value >= max}
          onClick={() => step(1)}
          className={STEP}
        >
          +
        </button>
      </div>
      <p className="text-sm">
        {changed
          ? `${text.changed(joker, saved, value, next)} ${text.example(
              joker,
              example(value),
              example(saved),
            )}`
          : text.unchanged(joker, value)}
      </p>
      {changed && (
        <button
          type="button"
          disabled={pending}
          onClick={() => save(value, saved)}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-3 font-bold text-brand-foreground disabled:opacity-60"
        >
          {pending ? text.saving : text.save(next?.day ?? null)}
        </button>
      )}
      {!changed && undo !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm font-semibold text-success-text">
            {text.saved(joker, value)}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => save(undo, null)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-border px-4 font-bold disabled:opacity-60"
          >
            {pending ? text.saving : text.undo}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[error]}
        </p>
      )}
    </div>
  );
}
