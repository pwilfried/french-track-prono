import { notFound, redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getLeague } from "@/application/leagues";
import { HandOverForm } from "@/components/leagues/league-forms";
import { LeagueHero } from "@/components/leagues/league-hero";

import { messages } from "../../../messages.fr";
import { leaguePorts, runsLeague } from "../../data";

export default async function HandOverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ports = await leaguePorts(`/ligues/${id}/confier`);
  let found;
  try {
    found = await getLeague(ports).execute({ leagueId: id });
  } catch (error) {
    if (error instanceof UseCaseError) notFound();
    throw error;
  }
  // Only the owner hands the league over, the official one only as an admin (#2673).
  if (!(await runsLeague(found.league, ports.userId))) redirect(`/ligues/${id}?onglet=membres`);
  // Only a member present can take the league over (#1202).
  const others = found.members.filter((m) => m.userId !== ports.userId && !m.leftAt);

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <LeagueHero
        title={messages.leagues.handOverTitle}
        subtitle={messages.leagues.handOverSubtitle}
        back={{ href: `/ligues/${id}?onglet=membres`, label: found.league.name }}
        tone="game"
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-5">
        {others.length === 0 ? (
          <p className="rounded-3xl bg-game-card p-4 ring-1 ring-game-edge">
            {messages.leagues.handOverNobody}
          </p>
        ) : (
          <>
            <HandOverForm leagueId={id} members={others} />
            <p className="px-1 text-game-ink-soft">{messages.leagues.handOverNote}</p>
          </>
        )}
      </div>
    </main>
  );
}
