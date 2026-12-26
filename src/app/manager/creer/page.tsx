import { UseCaseError } from "@/application/errors";
import { listJokerChoices } from "@/application/league-jokers";
import { listSeasonCompetitions, type SeasonCompetition } from "@/application/manager-leagues";
import { ErrorNotice } from "@/components/error-notice";
import { BackHeader } from "@/components/game/back-header";
import { Info } from "@/components/game/icons";
import { jokerValuesOf } from "@/domain/joker-values";
import { isManagerJoker, type ManagerJoker } from "@/domain/manager-jokers";
import { createSupabaseLeagueJokerRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { CreateManagerLeagueForm } from "../create-form";
import { loadScale } from "../../scale";
import { getSessionClient } from "../../session";
import { managerPorts } from "../data";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../suspension";

/**
 * The cards the creator picks from (#2212): the Manager jokers the admin turned on, and the ones
 * turned on recently (« Nouveau »). None when they cannot be read: the league gets the proposed
 * selection.
 */
async function loadJokerChoices(): Promise<{ available: ManagerJoker[]; fresh: ManagerJoker[] }> {
  try {
    const jokers = createSupabaseLeagueJokerRepository(await getSessionClient());
    const choice = await listJokerChoices({ jokers }).execute({ game: "manager", now: new Date() });
    return {
      available: choice.available.filter(isManagerJoker),
      fresh: choice.fresh.filter(isManagerJoker),
    };
  } catch (error) {
    if (error instanceof UseCaseError) return { available: [], fresh: [] };
    throw error;
  }
}

/**
 * Creating a French Track Manager league (#419): a name, its visibility and its competitions, the
 * number of players following from them (#644), then its jokers (#2212).
 */
async function CreateManagerLeaguePage() {
  const ports = await managerPorts("/manager/creer");
  let competitions: SeasonCompetition[] | "error";
  const jokers = loadJokerChoices();
  try {
    competitions = await listSeasonCompetitions(ports).execute();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    competitions = "error";
  }
  const [choices, scale] = await Promise.all([jokers, loadScale()]);
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader
          href="/manager"
          label={messages.manager.back}
          title={messages.manager.createTitle}
          subtitle={messages.manager.createSubtitle}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <SuspensionBanner />
        <p className="flex gap-2.5 rounded-2xl bg-game-card p-3.5 text-[13px] leading-snug text-game-ink-soft ring-1 ring-game-edge">
          <Info className="mt-px size-[18px] shrink-0" />
          {messages.manager.rulesNote}
        </p>
        {competitions === "error" ? (
          <ErrorNotice retryHref="/manager/creer" message={messages.errors.LEAGUES_UNAVAILABLE} />
        ) : (
          <CreateManagerLeagueForm
            competitions={competitions}
            jokers={choices.available}
            freshJokers={choices.fresh}
            jokerValues={jokerValuesOf(scale)}
          />
        )}
      </div>
    </main>
  );
}

export default withSuspension(CreateManagerLeaguePage);
