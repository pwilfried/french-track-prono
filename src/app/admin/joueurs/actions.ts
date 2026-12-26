"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  deletePlayer,
  findPlayerByEmail,
  getAdminPlayer,
  getPlayerLeagues,
  listAdminPlayers,
  renamePlayer,
  setPlayerBlocked,
  signPlayerOut,
  type AdminPlayer,
  type PlayerLeague,
  type PlayerPageQuery,
} from "@/application/player-moderation";
import { createSupabasePlayerModerationRepository } from "@/infra";

import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";
import { playerRow, type PlayerRow } from "./rows";

export type PlayerListResult = { error?: ErrorCode; count?: number };

/** The players to show, or why there are none to show. */
export type PlayerSearchResult = { players: PlayerRow[]; total: number } | { error: ErrorCode };

async function players() {
  const { client } = await adminOnly();
  return createSupabasePlayerModerationRepository(client);
}

/** What the work gives, or its known error code; anything else is a bug and stays visible. */
async function orError<T>(work: () => Promise<T>): Promise<T | { error: ErrorCode }> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

async function run(work: () => Promise<number>): Promise<PlayerListResult> {
  return orError(async () => {
    const count = await work();
    revalidatePath("/admin/joueurs");
    // A blocked or deleted player leaves the cached rankings (#824).
    publicDataChanged("player");
    return { count };
  });
}

async function search(
  read: (ports: { players: Awaited<ReturnType<typeof players>> }) => Promise<{
    players: AdminPlayer[];
    total: number;
  }>,
): Promise<PlayerSearchResult> {
  const ports = { players: await players() };
  return orError(async () => {
    const page = await read(ports);
    return { players: page.players.map(playerRow), total: page.total };
  });
}

const alone = (player: AdminPlayer | null) => ({
  players: player ? [player] : [],
  total: player ? 1 : 0,
});

/** A page of the list, searched and filtered in the database (#1323). */
export async function searchPlayersAction(query: PlayerPageQuery): Promise<PlayerSearchResult> {
  return search((ports) => listAdminPlayers(ports).execute(query));
}

/** A search by exact e-mail: an action, so that the address never shows in a URL. */
export async function findPlayerByEmailAction(email: string): Promise<PlayerSearchResult> {
  return search(async (ports) => alone(await findPlayerByEmail(ports).execute({ email })));
}

/** The player found by e-mail, read again after an action on them: not a new search. */
export async function readPlayerAction(playerId: string): Promise<PlayerSearchResult> {
  return search(async (ports) => alone(await getAdminPlayer(ports).execute({ playerId })));
}

export async function setBlockedAction(ids: string[], blocked: boolean): Promise<PlayerListResult> {
  const repository = await players();
  return run(async () => {
    for (const playerId of ids)
      await setPlayerBlocked({ players: repository }).execute({ playerId, blocked });
    return ids.length;
  });
}

/** Deletion is confirmed in the page's confirmation window before this runs. */
export async function deletePlayersAction(ids: string[]): Promise<PlayerListResult> {
  const repository = await players();
  return run(async () => {
    for (const playerId of ids) await deletePlayer({ players: repository }).execute({ playerId });
    return ids.length;
  });
}

/** Signs a player out of every device (#2381), confirmed in the page's window before this runs. */
export async function signPlayerOutAction(playerId: string): Promise<PlayerListResult> {
  const repository = await players();
  return orError(async () => {
    await signPlayerOut({ players: repository }).execute({ playerId });
    return { count: 1 };
  });
}

/** Replaces an offensive pseudo (#1213), confirmed in the page's window before this runs. */
export async function renamePlayerAction(
  playerId: string,
  pseudo: string,
): Promise<PlayerListResult> {
  const repository = await players();
  return run(async () => {
    await renamePlayer({ players: repository }).execute({ playerId, pseudo });
    return 1;
  });
}

/** The leagues of a player, read when the admin opens their sheet. */
export async function playerLeaguesAction(
  playerId: string,
): Promise<{ leagues?: PlayerLeague[]; error?: ErrorCode }> {
  const repository = await players();
  return orError(async () => ({
    leagues: await getPlayerLeagues({ players: repository }).execute({ playerId }),
  }));
}
