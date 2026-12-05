"use client";

import { useActionState, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { ConfirmDialog } from "@/components/admin/admin-list";
import { buttonVariants } from "@/components/ui/button";
import { PSEUDO_MAX_LENGTH } from "@/domain/profile";
import { isCutover, seasonName, type SeasonCutover } from "@/domain/season";

import {
  awardTrophiesAction,
  setCutoverAction,
  setWitnessAction,
  type AwardState,
  type CutoverState,
  type WitnessState,
} from "./actions";

const text = messages.adminTrophies;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base";

/** The FrenchTrack account of the Témoin d'or, by its pseudo (#807). */
export function WitnessForm({ pseudo }: { pseudo: string | null }) {
  const [state, action] = useActionState<WitnessState, FormData>(setWitnessAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="witness" className="text-sm font-semibold">
        {text.witnessLabel}
      </label>
      <input
        id="witness"
        name="pseudo"
        defaultValue={pseudo ?? ""}
        maxLength={PSEUDO_MAX_LENGTH}
        autoComplete="off"
        className={field}
      />
      <SubmitButton pendingLabel={text.saving} variant="muted">
        {text.save}
      </SubmitButton>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.outcome && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {state.outcome === "saved" ? text.witnessSaved : text.witnessCleared}
        </p>
      )}
    </form>
  );
}

/** Draws the trophies of a season again; they replace the previous ones (#822). */
export function AwardForm({
  seasons,
  current,
}: {
  seasons: { season: number; name: string }[];
  current: number;
}) {
  const [state, action] = useActionState<AwardState, FormData>(awardTrophiesAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="season" className="text-sm font-semibold">
        {text.seasonLabel}
      </label>
      <select id="season" name="season" defaultValue={String(current)} className={field}>
        {seasons.map((s) => (
          <option key={s.season} value={s.season}>
            {s.name}
          </option>
        ))}
      </select>
      <SubmitButton pendingLabel={text.awarding}>{text.award}</SubmitButton>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.awarded && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {text.awarded(seasonName(state.awarded.season), state.awarded.count, state.awarded.fresh)}
        </p>
      )}
    </form>
  );
}

const MONTHS = [7, 8, 9, 10, 11, 12];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/**
 * The cutover of the athletics season (#1225): a month and a day, changed after a confirmation
 * window; the change is written in the admin log.
 */
export function CutoverForm({ cutover }: { cutover: SeasonCutover }) {
  const [chosen, setChosen] = useState(cutover);
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<CutoverState>({});
  const [pending, startTransition] = useTransition();
  const label = text.cutover(chosen.month, chosen.day);
  const valid = isCutover(chosen);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setState({});
        if (valid) setAsking(true);
        else setState({ error: "SEASON_CUTOVER_INVALID" });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {text.dayLabel}
          <select
            name="day"
            value={chosen.day}
            onChange={(e) => setChosen({ ...chosen, day: Number(e.target.value) })}
            className={field}
          >
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {text.monthLabel}
          <select
            name="month"
            value={chosen.month}
            onChange={(e) => setChosen({ ...chosen, month: Number(e.target.value) })}
            className={field}
          >
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {text.month(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        type="submit"
        className={buttonVariants({ variant: "muted" })}
        disabled={pending || (chosen.month === cutover.month && chosen.day === cutover.day)}
      >
        {pending ? text.saving : text.changeCutover}
      </button>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {text.cutoverSaved(text.cutover(state.saved.month, state.saved.day))}
        </p>
      )}
      <ConfirmDialog
        pending={
          asking
            ? {
                title: text.cutoverConfirmTitle,
                body: text.cutoverConfirmBody(label),
                submit: text.changeCutover,
              }
            : null
        }
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          startTransition(async () => setState(await setCutoverAction(chosen.month, chosen.day)));
        }}
      />
    </form>
  );
}
