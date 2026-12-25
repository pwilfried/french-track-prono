import { notFound, redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { listJokerChoices } from "@/application/league-jokers";
import { getManagerLeague, listManagerNewJokers } from "@/application/manager-leagues";
import { BackHeader } from "@/components/game/back-header";
import { jokerValuesOf } from "@/domain/joker-values";
import { isManagerJoker, MANAGER_JOKERS } from "@/domain/manager-jokers";
import { createSupabaseLeagueJokerRepository, createSupabaseManagerJokerRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { loadScale } from "../../../scale";
import { getSessionClient } from "../../../session";
import { managerPorts } from "../../data";
import { ChangeManagerJokersForm } from "../../jokers-form";

/**
 * « Changer les jokers » of a Manager league (#2212, creator only): the 5 cards picked again until
 * the mercato opens. Anyone else, a public league, or once the mercato is open, goes back to the
 * league. The jokers the admin turned on since say « Nouveau »; saving, even unchanged, stops
 * offering them.
 */
export default async function ChangeManagerJokersPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ports = await managerPorts(`/manager/${id}/jokers`);
  const client = await getSessionClient();
  const back = `/manager/${id}`;
  let league, current, choices, offered;
  try {
    [league, current, choices, offered] = await Promise.all([
      getManagerLeague(ports).execute({ id }),
      createSupabaseManagerJokerRepository(client).leagueJokers(id),
      listJokerChoices({ jokers: createSupabaseLeagueJokerRepository(client) }).execute({
        game: "manager",
        now: new Date(),
      }),
      listManagerNewJokers(ports).execute({ leagueId: id }),
    ]);
  } catch (error) {
    if (error instanceof UseCaseError) notFound();
    throw error;
  }
  if (league.ownerId !== ports.userId || league.isPublic || league.mercato.openedAt !== null) {
    redirect(back);
  }

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader href={back} label={league.name} title={messages.leagueJokers.edit.title} />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <ChangeManagerJokersForm
          leagueId={id}
          jokerValues={jokerValuesOf(await loadScale())}
          current={MANAGER_JOKERS.filter((j) => current.includes(j))}
          available={choices.available.filter(isManagerJoker)}
          // The jokers offered to swap a card are « Nouveau » too, however long ago turned on.
          fresh={[...choices.fresh.filter(isManagerJoker), ...offered]}
        />
      </div>
    </main>
  );
}
