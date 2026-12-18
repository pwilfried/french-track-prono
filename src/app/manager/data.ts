import { redirect } from "next/navigation";

import { createSupabaseManagerLeagueRepository } from "@/infra";

import { getCurrentUser, getSessionClient } from "../session";

/** The signed-in player and their Manager leagues; a visitor goes to the sign-in first. */
export async function managerPorts(back: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(back)}`);
  return {
    userId: user.userId,
    managerLeagues: createSupabaseManagerLeagueRepository(await getSessionClient()),
  };
}

/**
 * A page of a league that no longer exists, often opened from a notification (#1277): a round not
 * revealed yet, a matchday or a competition gone. Back to the league with a word, rather than a
 * page not found. The league page still refuses a player who is not in it.
 */
export function backToLeague(id: string): never {
  redirect(`/manager/${id}?introuvable=1`);
}
