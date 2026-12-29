"use client";

import { useState } from "react";
import { SECTION_TITLE } from "@/components/game/section-title";

import { messages } from "@/app/messages.fr";
import type { SeasonCompetition } from "@/application/manager-leagues";
import { SubmitButton } from "@/components/account/submit-button";
import { SeasonCompetitionPicker } from "@/components/leagues/season-competition-picker";
import { buttonVariants } from "@/components/ui/button";
import { parisToUtc } from "@/domain/competition";
import {
  firstRoundEnd,
  mercatoDeadline,
  mercatoRounds,
  seasonStart,
  type RoundMode,
} from "@/domain/manager-league";
import { ROUND_HOUR_CHOICES, type RoundRules } from "@/domain/manager-round";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import {
  launchMercatoAction,
  setCompetitionsAction,
  setMercatoAction,
  type MercatoFormState,
} from "./mercato-actions";

const text = messages.manager;

const chip =
  "inline-flex min-h-11 items-center rounded-full border-2 border-border bg-card px-4 py-1 text-sm font-semibold peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-4 peer-focus-visible:ring-ring";
const legend = SECTION_TITLE;
const select = "min-h-11 w-full rounded-xl border-2 border-border bg-card px-2.5 text-base";

function FormOutcome({ state, saved }: { state: MercatoFormState; saved: string }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm font-semibold text-accent-text">
        {messages.errors[state.error]}
      </p>
    );
  }
  return state.saved ? (
    <p role="status" className="text-sm font-semibold text-success-text">
      {saved}
    </p>
  ) : null;
}

/**
 * The number of players and the competitions of the league, changed by its creator until the
 * mercato (#2100): never fewer players than already in; the format follows, and a league that
 * goes to a single round tells why, where the creator is.
 */
export function CompetitionsForm({
  leagueId,
  competitions,
  started,
  chosen,
  players,
  members,
}: {
  leagueId: string;
  /** The league's competitions still to come and those available, first one first. */
  competitions: SeasonCompetition[];
  /** The league's competitions already started (#2818): out at the next save. */
  started: SeasonCompetition[];
  chosen: string[];
  players: number;
  /** The players already in. */
  members: number;
}) {
  const [state, form] = useSafeActionState<MercatoFormState>(
    setCompetitionsAction,
    {},
    { toSingleRound: undefined },
  );
  return (
    <form {...form} className="flex flex-col gap-4 rounded-card border border-border bg-card p-4">
      <input type="hidden" name="league" value={leagueId} />
      {started.length > 0 && (
        <p className="rounded-2xl px-3.5 py-3 text-sm ring-2 ring-game-gold-stroke">
          {text.competitionsStarted(started.length, started.map((c) => c.name).join(", "))}
        </p>
      )}
      <SeasonCompetitionPicker
        competitions={competitions}
        chosen={chosen}
        name="competitions"
        players={{ initial: players, atLeast: members, name: "players" }}
        label={text.competitionsEditLabel}
        hint={text.competitionsEditHint}
        empty={text.competitionsNone}
        submitLabel={text.saveCompetitions}
        pendingLabel={text.savingMercato}
      />
      <FormOutcome state={state} saved={text.competitionsSaved} />
      {state.toSingleRound !== undefined && (
        <div
          role="status"
          className="flex flex-col gap-1 rounded-2xl px-3.5 py-3 text-sm ring-2 ring-game-gold-stroke"
        >
          <p className="font-bold">{text.toSingleRoundTitle}</p>
          <p>{text.toSingleRoundBody(state.toSingleRound)}</p>
        </div>
      )}
    </form>
  );
}

/**
 * The mercato settings of the creator (#619): start in Paris time, round durations, then the
 * deadline of the mercato, the start of the season (#1166); no number of rounds. With custom
 * rounds, warns when the first round would end less than 1 hour before the first competition
 * (#644).
 */
export function MercatoSettingsForm({
  leagueId,
  startsAt,
  rounds,
  automatic,
  competitions,
}: {
  leagueId: string;
  /** Paris time, "YYYY-MM-DDTHH:mm", or "". */
  startsAt: string;
  rounds: RoundMode;
  /** The rounds « Automatique » gives this league (`automaticRounds`, #2627). */
  automatic: RoundRules;
  /** The competitions of the league, first one first. */
  competitions: SeasonCompetition[];
}) {
  const [state, form] = useSafeActionState<MercatoFormState>(setMercatoAction, {});
  const [mode, setMode] = useState(rounds.mode);
  const [start, setStart] = useState(startsAt);
  const [now] = useState(() => new Date().toISOString());
  const [custom, setCustom] = useState(
    rounds.mode === "custom" ? rounds : { firstHours: 24, nextHours: 24 },
  );
  const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start) ? start : null;
  const opensAt = local ? parisToUtc(local) : now;
  const chosen = mercatoRounds(mode === "custom" ? { ...custom, mode } : { mode }, automatic);
  const season =
    mode === "custom" ? seasonStart(competitions, firstRoundEnd(opensAt, chosen)) : null;
  const deadline = mercatoDeadline(competitions, opensAt, chosen);
  return (
    <form {...form} className="flex flex-col gap-4 rounded-card border border-border bg-card p-4">
      <input type="hidden" name="league" value={leagueId} />
      <label className="flex flex-col gap-1.5">
        <span className={legend}>{text.startsAtLabel}</span>
        <input
          type="datetime-local"
          name="startsAt"
          value={start}
          onChange={(event) => setStart(event.target.value)}
          className={select}
        />
        <span className="text-sm text-muted-foreground">{text.startsAtHint}</span>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className={legend}>{text.roundsLabel}</legend>
        <div className="flex flex-wrap gap-2">
          {(["auto", "custom"] as const).map((m) => (
            <label key={m} className="cursor-pointer">
              <input
                type="radio"
                name="mode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="peer sr-only"
              />
              <span className={chip}>
                {m === "auto"
                  ? text.roundsAuto(automatic.firstHours, automatic.nextHours, automatic.longRounds)
                  : text.roundsCustom}
              </span>
            </label>
          ))}
        </div>
        {mode === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["firstHours", text.firstRoundLabel],
                ["nextHours", text.nextRoundsLabel],
              ] as const
            ).map(([name, label]) => (
              <label key={name} className="flex flex-col gap-1.5 text-sm font-semibold">
                {label}
                <select
                  name={name}
                  value={custom[name]}
                  onChange={(event) =>
                    setCustom((current) => ({ ...current, [name]: Number(event.target.value) }))
                  }
                  className={select}
                >
                  {ROUND_HOUR_CHOICES.map((h) => (
                    <option key={h} value={h}>
                      {text.hours(h)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
        {season?.missed && (
          <p
            role="alert"
            className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
          >
            {text.seasonMissed(
              season.missed.name,
              text.day(season.missed.firstEventAt),
              season.first?.name ?? null,
            )}
          </p>
        )}
        {deadline && (
          <p className="text-sm text-muted-foreground">
            {text.mercatoDeadline(text.when(deadline))}
          </p>
        )}
      </fieldset>

      <SubmitButton pendingLabel={text.savingMercato} variant="muted">
        {text.saveMercato}
      </SubmitButton>
      <FormOutcome state={state} saved={text.mercatoSaved} />
    </form>
  );
}

/**
 * « Lancer le mercato maintenant », active only once every player awaited is in and enough
 * competitions start after the planned end of the mercato (`short` when not, #644).
 */
export function LaunchMercatoForm({
  leagueId,
  awaited,
  short,
}: {
  leagueId: string;
  awaited: number;
  short: boolean;
}) {
  const [state, form] = useSafeActionState<MercatoFormState>(launchMercatoAction, {});
  return (
    <form {...form} className="flex flex-col gap-2">
      <input type="hidden" name="league" value={leagueId} />
      {awaited > 0 || short ? (
        <button type="button" disabled className={`${buttonVariants()} w-full`}>
          {awaited > 0 ? text.launchWaiting(awaited) : text.launch}
        </button>
      ) : (
        <SubmitButton pendingLabel={text.launching}>{text.launch}</SubmitButton>
      )}
      {short && awaited === 0 && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {text.seasonShort}
        </p>
      )}
      <FormOutcome state={state} saved="" />
    </form>
  );
}
