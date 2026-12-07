"use server";

import { revalidatePath } from "next/cache";

import { addAdmin, removeAdmin } from "@/application/admin-team";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { createSupabaseAdminTeamRepository } from "@/infra";

import { formText } from "../../form-data";
import { adminOnly } from "../guard";

export type TeamState = { error?: ErrorCode; done?: string };

/**
 * « Ajouter » (#1297): the owner gives the back-office to a player. Asks a code of the app typed
 * a moment ago (else the second factor page); the database checks the owner and logs the change.
 */
export async function addAdminAction(_: TeamState, data: FormData): Promise<TeamState> {
  const { client } = await adminOnly({ freshCode: true });
  const pseudo = formText(data, "pseudo").trim();
  try {
    await addAdmin({ team: createSupabaseAdminTeamRepository(client) }).execute({
      pseudo,
      confirmed: formText(data, "confirm") === "1",
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/equipe");
  return { done: pseudo };
}

/** « Retirer » (#1297): the owner takes the back-office back from an admin; fresh code too. */
export async function removeAdminAction(_: TeamState, data: FormData): Promise<TeamState> {
  const { client } = await adminOnly({ freshCode: true });
  try {
    await removeAdmin({ team: createSupabaseAdminTeamRepository(client) }).execute({
      userId: formText(data, "userId").slice(0, 64),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/equipe");
  return { done: formText(data, "pseudo").slice(0, 64) };
}
