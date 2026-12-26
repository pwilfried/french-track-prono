"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { UndoOutcome } from "@/application/list-admin-actions";
import {
  deletePlayer,
  dismissPseudoReports,
  findPlayerByEmail,
  liftPlayerSuspension,
  listAdminPlayers,
  replacePlayerPseudo,
  signPlayerOut,
  suspendPlayer,
  type AdminPlayer,
  type PlayerPageQuery,
} from "@/application/player-moderation";
import { undoAdminAction } from "@/application/undo-admin-action";
import type { SuspensionLength } from "@/domain/player-suspension";
import {
  createSupabaseAdminLogRepository,
  createSupabasePlayerModerationRepository,
} from "@/infra";

import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";
import { playerRow, type PlayerRow } from "./rows";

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

/** A page of the list, searched and filtered in the database (#1323). */
export async function searchPlayersAction(query: PlayerPageQuery): Promise<PlayerSearchResult> {
  return search((ports) => listAdminPlayers(ports).execute(query));
}

/** A search by exact e-mail: an action, so that the address never shows in a URL. */
export async function findPlayerByEmailAction(email: string): Promise<PlayerSearchResult> {
  return search(async (ports) => {
    const player = await findPlayerByEmail(ports).execute({ email });
    return { players: player ? [player] : [], total: player ? 1 : 0 };
  });
}

/** What an action on the file did (#1324): the line of the Historique to undo it, or why not. */
export type FileResult = { line?: string; error?: ErrorCode };

/** Runs an action on a player; the file, the list and the cached rankings (#824) follow it. */
async function change(
  work: (ports: { players: Awaited<ReturnType<typeof players>> }) => Promise<FileResult | void>,
): Promise<FileResult> {
  const ports = { players: await players() };
  return orError(async () => {
    const result = await work(ports);
    revalidatePath("/admin/joueurs", "layout");
    publicDataChanged("player");
    return result ?? {};
  });
}

export async function suspendPlayerAction(
  playerId: string,
  length: SuspensionLength,
  reason: string,
): Promise<FileResult> {
  return change((ports) => suspendPlayer(ports).execute({ playerId, length, reason }));
}

export async function liftSuspensionAction(playerId: string): Promise<FileResult> {
  return change((ports) => liftPlayerSuspension(ports).execute({ playerId }));
}

/** « Annuler » right after a suspension or its lifting: as from the Historique. */
export async function undoSanctionAction(line: string): Promise<{ outcome: UndoOutcome }> {
  const { client } = await adminOnly();
  const outcome = await undoAdminAction({ log: createSupabaseAdminLogRepository(client) }).execute({
    id: line,
  });
  revalidatePath("/admin/joueurs", "layout");
  publicDataChanged("player");
  return { outcome };
}

/** Replaces an offensive or misleading pseudo and warns the player (#2388). */
export async function replacePseudoAction(playerId: string, reason: string): Promise<FileResult> {
  return change((ports) => replacePlayerPseudo(ports).execute({ playerId, reason }));
}

/** « Rien à reprocher » to a reported pseudo (#2388). */
export async function dismissPseudoReportsAction(playerId: string): Promise<FileResult> {
  return change((ports) => dismissPseudoReports(ports).execute({ playerId }));
}

/** Signs a player out of every device (#2381), confirmed in the page's window before this runs. */
export async function signPlayerOutAction(playerId: string): Promise<FileResult> {
  return change((ports) => signPlayerOut(ports).execute({ playerId }));
}

/** Deletes the account, then leaves its file for the list. */
export async function deletePlayerAction(playerId: string, reason: string): Promise<FileResult> {
  const result = await change((ports) => deletePlayer(ports).execute({ playerId, reason }));
  if (result.error) return result;
  redirect("/admin/joueurs?supprime=1");
}
