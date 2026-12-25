"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  deleteReportedLeague,
  dismissLeagueReports,
  getLeagueMembers,
  removeLeagueMember,
  renameReportedLeague,
  type AdminLeagueMember,
} from "@/application/league-moderation";
import {
  deleteManagerLeague,
  getManagerLeagueMembers,
  removeManagerMember,
  renameManagerLeague,
  type AdminManagerMember,
} from "@/application/manager-league-moderation";
import { dismissMomentReports, hideMomentReaction } from "@/application/moment-reactions";
import {
  createSupabaseLeagueModerationRepository,
  createSupabaseManagerLeagueModerationRepository,
  createSupabaseMomentReactionRepository,
  createSupabaseRankingRepository,
} from "@/infra";

import { currentCompetitionDay, loadCompetitions, loadSeasonCutover } from "../../competition";
import { adminOnly } from "../guard";

export type LeagueListResult = { error?: ErrorCode; count?: number };

async function moderation() {
  const { client } = await adminOnly();
  return createSupabaseLeagueModerationRepository(client);
}

async function run(work: () => Promise<number>): Promise<LeagueListResult> {
  try {
    const count = await work();
    revalidatePath("/admin/ligues");
    return { count };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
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

/** The members of a league with the points of its page (#1311), read when the admin opens its sheet. */
export async function leagueMembersAction(
  leagueId: string,
): Promise<{ members?: AdminLeagueMember[]; error?: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    const [{ coming, past }, cutover] = await Promise.all([
      loadCompetitions(),
      loadSeasonCutover(),
    ]);
    return {
      members: await getLeagueMembers({
        moderation: createSupabaseLeagueModerationRepository(client),
        ranking: createSupabaseRankingRepository(client),
      }).execute({
        leagueId,
        competitions: [...coming, ...past],
        today: currentCompetitionDay(),
        cutover,
      }),
    };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/** The admin hides a reported reaction or message of a feed: gone for everyone (#672). */
export async function hideMomentReactionAction(reactionId: string): Promise<LeagueListResult> {
  const { client } = await adminOnly();
  return run(async () => {
    await hideMomentReaction({
      reactions: createSupabaseMomentReactionRepository(client),
    }).execute({ reactionId });
    return 1;
  });
}

/** The reports were unfounded: the reaction stays (#672). */
export async function dismissMomentReportsAction(reactionId: string): Promise<LeagueListResult> {
  const { client } = await adminOnly();
  return run(async () => {
    await dismissMomentReports({
      reactions: createSupabaseMomentReactionRepository(client),
    }).execute({ reactionId });
    return 1;
  });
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
