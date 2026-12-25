import { notFound, redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getLeagueJokerChoice, listJokerChoices } from "@/application/league-jokers";
import { getLeague } from "@/application/leagues";
import { ChangeLeagueJokersForm } from "@/components/leagues/league-forms";
import { LeagueHero } from "@/components/leagues/league-hero";
import { jokerValuesOf } from "@/domain/joker-values";
import { isPredictionJoker } from "@/domain/league-jokers";

import { messages } from "../../../messages.fr";
import { loadScale } from "../../../scale";
import { leaguePorts } from "../../data";

/**
 * « Changer les jokers » (#2043, creator only): the 5 cards of the league, picked again until its
 * first locked event. Anyone else, or once the choice is frozen, goes back to the jokers tab. The
 * jokers the admin turned on recently say « Nouveau »; saving, even unchanged, stops offering them.
 */
export default async function ChangeLeagueJokersPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ports = await leaguePorts(`/ligues/${id}/jokers`);
  const back = `/ligues/${id}?onglet=jokers`;
  let found, choice, available;
  try {
    [found, choice, available] = await Promise.all([
      getLeague(ports).execute({ leagueId: id }),
      getLeagueJokerChoice(ports).execute({ leagueId: id }),
      listJokerChoices(ports).execute({ game: "predictions", now: new Date() }),
    ]);
  } catch (error) {
    if (error instanceof UseCaseError) notFound();
    throw error;
  }
  const { league } = found;
  if (league.ownerId !== ports.userId || !choice.editable) redirect(back);

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <LeagueHero
        title={messages.leagueJokers.edit.title}
        back={{ href: back, label: league.name }}
        tone="game"
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <ChangeLeagueJokersForm
          leagueId={id}
          current={choice.jokers}
          available={available.available.filter(isPredictionJoker)}
          // The jokers offered to swap a card are « Nouveau » too, however long ago turned on.
          fresh={[...available.fresh.filter(isPredictionJoker), ...choice.offered]}
          jokerValues={jokerValuesOf(await loadScale())}
        />
      </div>
    </main>
  );
}
