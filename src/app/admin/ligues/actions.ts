"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  deleteReportedLeague,
  dismissLeagueReports,
  removeLeagueMember,
  renameReportedLeague,
  setLeagueAdmin,
  setOfficialLeague,
} from "@/application/league-moderation";
import { closeLeague, reopenLeague } from "@/application/leagues";
import type { UndoOutcome } from "@/application/list-admin-actions";
import {
  deleteManagerLeague,
  getManagerLeagueMembers,
  removeManagerMember,
  renameManagerLeague,
  type AdminManagerMember,
} from "@/application/manager-league-moderation";
import { undoAdminAction } from "@/application/undo-admin-action";
import {
  createSupabaseAdminLogRepository,
  createSupabaseLeagueModerationRepository,
  createSupabaseLeagueRepository,
  createSupabaseManagerLeagueModerationRepository,
} from "@/infra";

import { adminOnly } from "../guard";

export type LeagueListResult = { error?: ErrorCode; count?: number };

async function moderation() {
  const { client } = await adminOnly();
  return createSupabaseLeagueModerationRepository(client);
}

async function run(work: () => Promise<number>): Promise<LeagueListResult> {
  try {
    const count = await work();
    revalidatePath("/admin/ligues", "layout");
    return { count };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/** An action of a file: `line`, the line of the Historique that « Annuler » undoes. */
export type FileResult = { error?: ErrorCode; line?: string };

async function onFile(work: () => Promise<{ line: string } | void>): Promise<FileResult> {
  let line: string | undefined;
  const { error } = await run(async () => {
    line = (await work())?.line;
    return 1;
  });
  return { error, line };
}

export async function renameLeagueAction(
  leagueId: string,
  name: string,
): Promise<LeagueListResult> {
  const repository = await moderation();
  return run(async () => {
    await renameReportedLeague({ moderation: repository }).execute({ leagueId, name });
    return 1;
  });
}

export async function dismissReportsAction(ids: string[]): Promise<LeagueListResult> {
  const repository = await moderation();
  return run(async () => {
    for (const leagueId of ids)
      await dismissLeagueReports({ moderation: repository }).execute({ leagueId });
    return ids.length;
  });
}

/** Deletion is confirmed in the page's confirmation window before this runs. */
export async function deleteLeaguesAction(ids: string[]): Promise<LeagueListResult> {
  const repository = await moderation();
  return run(async () => {
    for (const leagueId of ids)
      await deleteReportedLeague({ moderation: repository }).execute({ leagueId });
    return ids.length;
  });
}

export async function removeMemberAction(
  leagueId: string,
  userId: string,
): Promise<LeagueListResult> {
  const repository = await moderation();
  return run(async () => {
    await removeLeagueMember({ moderation: repository }).execute({ leagueId, userId });
    return 1;
  });
}

/** Gives a league whose admin is inactive to one of its members (#1326). */
export async function setLeagueAdminAction(leagueId: string, userId: string): Promise<FileResult> {
  const repository = await moderation();
  return onFile(() => setLeagueAdmin({ moderation: repository }).execute({ leagueId, userId }));
}

/** Makes a public league the official one, or stops it (#1327). `former`: who lost the status. */
export async function setOfficialLeagueAction(
  leagueId: string,
  official: boolean,
): Promise<FileResult & { former?: string | null }> {
  const repository = await moderation();
  let former: string | null | undefined;
  const result = await onFile(async () => {
    const change = await setOfficialLeague({ moderation: repository }).execute({
      leagueId,
      official,
    });
    former = change?.former;
    return change ?? undefined;
  });
  return { ...result, former };
}

/** « Annuler », as from the Historique. */
export async function undoFileAction(
  line: string,
): Promise<{ outcome?: UndoOutcome; error?: ErrorCode }> {
  const { client } = await adminOnly();
  let outcome: UndoOutcome | undefined;
  const { error } = await onFile(async () => {
    outcome = await undoAdminAction({ log: createSupabaseAdminLogRepository(client) }).execute({
      id: line,
    });
  });
  return { outcome, error };
}

/** Closes the season of a league from its file, or opens the league again; confirmed first. */
export async function setLeagueClosedAction(
  leagueId: string,
  closed: boolean,
): Promise<FileResult> {
  const { client } = await adminOnly();
  const leagues = createSupabaseLeagueRepository(client);
  return onFile(() => (closed ? closeLeague : reopenLeague)({ leagues }).execute({ leagueId }));
}

/** Deletes the league of a file, confirmed first, then goes back to the list, which says so. */
export async function deleteLeagueAction(leagueId: string): Promise<FileResult> {
  const { error } = await deleteLeaguesAction([leagueId]);
  if (error) return { error };
  redirect("/admin/ligues?supprimee=1");
}

async function manager() {
  const { client } = await adminOnly();
  return createSupabaseManagerLeagueModerationRepository(client);
}

/** Renames a Manager league (#1213), confirmed in the page's window before this runs. */
export async function renameManagerLeagueAction(
  leagueId: string,
  name: string,
): Promise<LeagueListResult> {
  const repository = await manager();
  return run(async () => {
    await renameManagerLeague({ manager: repository }).execute({ leagueId, name });
    return 1;
  });
}

/** Deletion is confirmed in the page's confirmation window before this runs. */
export async function deleteManagerLeaguesAction(ids: string[]): Promise<LeagueListResult> {
  const repository = await manager();
  return run(async () => {
    for (const leagueId of ids)
      await deleteManagerLeague({ manager: repository }).execute({ leagueId });
    return ids.length;
  });
}

export async function removeManagerMemberAction(
  leagueId: string,
  userId: string,
): Promise<LeagueListResult> {
  const repository = await manager();
  return run(async () => {
    await removeManagerMember({ manager: repository }).execute({ leagueId, userId });
    return 1;
  });
}

/** The participants of a Manager league, read when the admin opens its sheet. */
export async function managerMembersAction(
  leagueId: string,
): Promise<{ members?: AdminManagerMember[]; error?: ErrorCode }> {
  try {
    return {
      members: await getManagerLeagueMembers({ manager: await manager() }).execute({ leagueId }),
    };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}
