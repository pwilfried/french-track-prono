"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import type { SeasonCompetition } from "@/application/manager-leagues";
import { LeagueNameField, PublicSwitch } from "@/components/leagues/league-forms";
import { SeasonCompetitionPicker } from "@/components/leagues/season-competition-picker";

import { createManagerLeagueAction, type ManagerLeagueFormState } from "./actions";

const text = messages.manager;

/** Errors about the competitions, shown under them rather than under the name. */
const COMPETITION_ERRORS = new Set([
  "MANAGER_COMPETITIONS_TOO_FEW",
  "MANAGER_COMPETITIONS_REFUSED",
  "MANAGER_PLAYERS_INVALID",
]);

/** The number of players a new league starts with, before the creator chooses (#2100). */
const DEFAULT_PLAYERS = 4;

/**
 * The name of the league, whether anyone may join it (#419), its number of players, then its
 * competitions: the format follows (#2100). The picker ends with the submit button (#663).
 */
export function CreateManagerLeagueForm({ competitions }: { competitions: SeasonCompetition[] }) {
  const [state, action] = useActionState<ManagerLeagueFormState, FormData>(
    createManagerLeagueAction,
    { value: "", isPublic: false, players: DEFAULT_PLAYERS, competitionIds: [] },
  );
  const competitionError = state.error && COMPETITION_ERRORS.has(state.error);
  return (
    <form action={action} noValidate className="flex flex-col gap-[22px]">
      <LeagueNameField
        value={state.value}
        error={state.error && !competitionError ? messages.errors[state.error] : undefined}
        label={text.nameLabel}
        hint={text.nameHint}
      />
      <PublicSwitch
        defaultChecked={state.isPublic}
        label={text.publicLabel}
        hint={text.publicHint}
      />
      {competitionError && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error!]}
        </p>
      )}
      <SeasonCompetitionPicker
        competitions={competitions}
        chosen={state.competitionIds}
        name="competitions"
        players={{ initial: state.players, atLeast: 1, name: "players" }}
        label={text.competitionsLabel}
        hint={text.competitionsHint}
        empty={text.competitionsNone}
        submitLabel={text.submit}
        pendingLabel={text.creating}
      />
    </form>
  );
}
