"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { SeasonCompetition } from "@/application/manager-leagues";
import { JokerChoicePicker } from "@/components/leagues/joker-choice";
import { LeagueNameField, PublicSwitch } from "@/components/leagues/league-forms";
import { SeasonCompetitionPicker } from "@/components/leagues/season-competition-picker";
import type { JokerValues } from "@/domain/joker-values";
import { missingAtFirst } from "@/domain/league-joker-choice";
import { managerPublicHand, PROPOSED_MANAGER_JOKERS } from "@/domain/manager-joker-choice";
import type { ManagerJoker } from "@/domain/manager-jokers";

import { createManagerLeagueAction, type ManagerLeagueFormState } from "./actions";
import { PlayFieldset } from "@/components/sanctions/suspension";
import { useSafeActionState } from "@/lib/use-safe-action-state";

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
 * competitions: the format follows (#2100). The picker ends with its jokers, then the submit
 * button (#663): the creator of a private league picks 5 cards, a selection proposed; a public one
 * shows its fixed set (#2212, boards/2043/choix `Manager`).
 */
export function CreateManagerLeagueForm({
  competitions,
  jokers = [],
  freshJokers = [],
  jokerValues,
}: {
  competitions: SeasonCompetition[];
  /** The jokers the admin turned on, the cards to pick from (#2212). */
  jokers?: readonly ManagerJoker[];
  /** Among them, the ones turned on recently: « Nouveau ». */
  freshJokers?: readonly ManagerJoker[];
  /** The values in force (#2377). */
  jokerValues: JokerValues;
}) {
  const [state, form] = useSafeActionState<ManagerLeagueFormState>(createManagerLeagueAction, {
    value: "",
    isPublic: false,
    players: DEFAULT_PLAYERS,
    competitionIds: [],
  });
  const [isPublicNow, setPublicNow] = useState(state.isPublic);
  const [missing, setMissing] = useState(() => missingAtFirst(PROPOSED_MANAGER_JOKERS, jokers));
  const jokersMissing = !isPublicNow && jokers.length > 0 && missing > 0;
  const competitionError = state.error && COMPETITION_ERRORS.has(state.error);
  return (
    <PlayFieldset>
      <form {...form} noValidate className="flex flex-col gap-[22px]">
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
          onChange={setPublicNow}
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
          submitLabel={jokersMissing ? messages.leagueJokers.choose.missing(missing) : text.submit}
          pendingLabel={text.creating}
          blocked={jokersMissing}
          footer={
            jokers.length > 0 && (
              <JokerChoicePicker
                key={state.jokers?.join() ?? ""}
                game="manager"
                available={jokers}
                fresh={freshJokers}
                values={jokerValues}
                initial={state.jokers}
                isPublic={isPublicNow}
                publicJokers={managerPublicHand(jokers)}
                onMissingChange={setMissing}
              />
            )
          }
        />
      </form>
    </PlayFieldset>
  );
}
