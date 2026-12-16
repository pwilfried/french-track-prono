"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import type { SeasonCompetition } from "@/application/manager-leagues";
import { LeagueNameField, PublicSwitch } from "@/components/leagues/league-forms";
import { SeasonCompetitionPicker } from "@/components/leagues/season-competition-picker";
import { MIN_SEASON_COMPETITIONS } from "@/domain/manager-league";

import { createManagerLeagueAction, type ManagerLeagueFormState } from "./actions";

const text = messages.manager;

/** Errors about the competitions, shown under them rather than under the name. */
const COMPETITION_ERRORS = new Set([
  "MANAGER_COMPETITIONS_TOO_FEW",
  "MANAGER_COMPETITIONS_REFUSED",
]);

/**
 * The name of the league, whether anyone may join it (#419), and its competitions: the number of
 * players follows (#644). The picker ends with the submit button, in its sticky bar (#663).
 */
export function CreateManagerLeagueForm({ competitions }: { competitions: SeasonCompetition[] }) {
  const [state, action] = useActionState<ManagerLeagueFormState, FormData>(
    createManagerLeagueAction,
    { value: "", isPublic: false, competitionIds: [] },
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
        minimum={MIN_SEASON_COMPETITIONS}
        withFormat
        label={text.competitionsLabel}
        hint={text.competitionsHint}
        empty={text.competitionsNone}
        submitLabel={text.submit}
        pendingLabel={text.creating}
      />
    </form>
  );
}
