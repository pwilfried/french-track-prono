import { UseCaseError } from "@/application/errors";
import { listNewLeagueJokers } from "@/application/league-jokers";
import { listSeasonCompetitions, type SeasonCompetition } from "@/application/manager-leagues";
import { ErrorNotice } from "@/components/error-notice";
import { BackHeader } from "@/components/game/back-header";
import { Info } from "@/components/game/icons";
import { ManagerJokerList } from "@/components/manager/manager-jokers";
import { isManagerJoker, type ManagerJoker } from "@/domain/manager-jokers";
import { createSupabaseLeagueJokerRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { CreateManagerLeagueForm } from "../create-form";
import { getSessionClient } from "../../session";
import { managerPorts } from "../data";

/** The jokers the new Manager league will receive (#1091); null when they cannot be read. */
async function loadNewLeagueJokers(): Promise<ManagerJoker[] | null> {
  try {
    const jokers = createSupabaseLeagueJokerRepository(await getSessionClient());
    return (await listNewLeagueJokers({ jokers }).execute({ game: "manager" })).filter(
      isManagerJoker,
    );
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/**
 * Creating a French Track Manager league (#419): a name, its visibility and its competitions, the
 * number of players following from them (#644).
 */
export default async function CreateManagerLeaguePage() {
  const ports = await managerPorts("/manager/creer");
  let competitions: SeasonCompetition[] | "error";
  const jokers = loadNewLeagueJokers();
  try {
    competitions = await listSeasonCompetitions(ports).execute();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    competitions = "error";
  }
  const newJokers = await jokers;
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
        <p className="flex gap-2.5 rounded-2xl bg-game-card p-3.5 text-[13px] leading-snug text-game-ink-soft ring-1 ring-game-edge">
          <Info className="mt-px size-[18px] shrink-0" />
          {messages.manager.rulesNote}
        </p>
        {competitions === "error" ? (
          <ErrorNotice retryHref="/manager/creer" message={messages.errors.LEAGUES_UNAVAILABLE} />
        ) : (
          <CreateManagerLeagueForm competitions={competitions} />
        )}
        {newJokers && (
          <section aria-labelledby="league-jokers" className="flex flex-col gap-2">
            <h2 id="league-jokers" className="font-game text-2xl leading-none font-black uppercase">
              {messages.leagueJokers.createTitle}
            </h2>
            <p className="text-sm leading-snug text-game-ink-soft">
              {messages.managerJokers.createText}
            </p>
            <ManagerJokerList jokers={newJokers} />
          </section>
        )}
      </div>
    </main>
  );
}
