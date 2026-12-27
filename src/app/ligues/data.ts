import { redirect } from "next/navigation";

import { listLeagueEvents } from "@/application/league-events";
import type { League } from "@/application/leagues";
import type { LeagueFamily, LeagueFamilyRule } from "@/domain/league-families";
import {
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueMomentRepository,
  createSupabaseLeagueRepository,
  createSupabaseMomentReactionRepository,
  readSecondFactor,
} from "@/infra";

import { isAdmin } from "../landing";
import { messages } from "../messages.fr";
import { getCurrentUser, getSessionClient } from "../session";
import { publicEventReader, publicDisciplines } from "../public-data";
import { playerRanking } from "../player-ranking";

/** The signed-in player and the league ports acting as them; a visitor goes to the sign-in first. */
export async function leaguePorts(back: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(back)}`);
  const client = await getSessionClient();
  return {
    userId: user.userId,
    leagues: createSupabaseLeagueRepository(client),
    ranking: playerRanking(client),
    // The jokers played count in the league rankings (#1090).
    jokers: createSupabaseLeagueJokerRepository(client),
    moments: createSupabaseLeagueMomentRepository(client),
    reactions: createSupabaseMomentReactionRepository(client),
  };
}

/**
 * Whether this player removes the members of the league and hands it over: its creator, except for
 * the official league, run by an admin of the app only (#2673; `private.runs_league` checks it too).
 */
export async function runsLeague(
  league: Pick<League, "ownerId" | "isOfficial">,
  userId: string,
): Promise<boolean> {
  if (league.ownerId !== userId) return false;
  if (!league.isOfficial) return true;
  const client = await getSessionClient();
  return (await isAdmin(client, userId)) && (await readSecondFactor(client)).level === "aal2";
}

/**
 * The finals of a league's competitions, ready for `LeagueEventList` (#613): whether each counts
 * in the league, or, with `adding`, whether it would count once that family is added now.
 */
export async function loadLeagueEvents(input: {
  competitionSlugs: string[];
  families: LeagueFamilyRule[];
  adding?: LeagueFamily;
}) {
  const events = await listLeagueEvents({
    events: publicEventReader(),
    disciplines: publicDisciplines(),
  }).execute({
    competitionSlugs: input.competitionSlugs,
    families: input.families,
    adding: input.adding ? { family: input.adding, now: new Date().toISOString() } : undefined,
  });
  const now = Date.now();
  return events.map((e) => ({
    id: e.id,
    slug: e.slug,
    name: messages.events.name(e.discipline, e.gender),
    competitionSlug: e.competitionSlug,
    family: e.disciplineFamily,
    startsAt: e.startsAt,
    lockAt: e.lockAt,
    counts: e.counts,
    cancellation: e.cancellation ?? null,
    phase: e.winner
      ? ("finished" as const)
      : e.cancellation
        ? ("cancelled" as const)
        : Date.parse(e.lockAt) <= now
          ? ("locked" as const)
          : ("upcoming" as const),
    winner: e.winner?.name ?? null,
  }));
}
