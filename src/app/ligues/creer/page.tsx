import { UseCaseError } from "@/application/errors";
import { listJokerChoices } from "@/application/league-jokers";
import { BackHeader } from "@/components/game/back-header";
import { CreateLeagueForm } from "@/components/leagues/league-forms";
import { isOpenToLeagues } from "@/domain/league";
import { jokerValuesOf } from "@/domain/joker-values";
import { isPredictionJoker, type PredictionJoker } from "@/domain/league-jokers";
import { pickableFromDays } from "@/domain/season-picker";

import { loadCompetitions } from "../../competition";
import { loadScale } from "../../scale";
import { paramList } from "../../search-params";
import { messages } from "../../messages.fr";
import { leaguePorts } from "../data";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../suspension";

/**
 * The cards to pick from for the new league, and the ones marked « Nouveau » (#2043); null when
 * they cannot be read.
 */
async function loadJokerChoices(
  ports: Awaited<ReturnType<typeof leaguePorts>>,
): Promise<{ available: PredictionJoker[]; fresh: PredictionJoker[] } | null> {
  try {
    const choices = await listJokerChoices(ports).execute({
      game: "predictions",
      now: new Date(),
    });
    return {
      available: choices.available.filter(isPredictionJoker),
      fresh: choices.fresh.filter(isPredictionJoker),
    };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/**
 * League creation: its name, its families and its competitions, ticked in the season picker of the
 * Manager (#721), the ones given in the address (`competition`) ticked from the start. Only the
 * competitions not finished are offered (#614).
 */
async function CreateLeaguePage({
  searchParams,
}: {
  searchParams: Promise<{ competition?: string | string[]; publique?: string }>;
}) {
  const params = await searchParams;
  const asked = [...new Set(paramList(params.competition))];
  const ports = await leaguePorts(
    asked.length
      ? `/ligues/creer?${new URLSearchParams(asked.map((slug) => ["competition", slug]))}`
      : "/ligues/creer",
  );
  const [{ coming }, jokers, scale] = await Promise.all([
    loadCompetitions(),
    loadJokerChoices(ports),
    loadScale(),
  ]);
  const now = new Date().toISOString();
  const competitions = coming.filter((c) => isOpenToLeagues(c, now)).map(pickableFromDays);
  const chosen = competitions.filter((c) => asked.includes(c.id)).map((c) => c.id);

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader
          href="/ligues"
          label={messages.leagues.back}
          title={messages.leagues.createTitle}
          subtitle={messages.leagues.createSubtitle}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <SuspensionBanner />
        <CreateLeagueForm
          competitions={competitions}
          chosen={chosen}
          isPublic={params.publique === "1"}
          jokers={jokers?.available ?? []}
          freshJokers={jokers?.fresh ?? []}
          jokerValues={jokerValuesOf(scale)}
        />
      </div>
    </main>
  );
}

export default withSuspension(CreateLeaguePage);
