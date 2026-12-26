"use server";

import { revalidatePath } from "next/cache";

import { setNationalTeamPick } from "@/application/national-team";
import { createSupabaseNationalTeamRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { refusalCode } from "../../../suspension";

/** Saves one pick (#2098); the database knows who asks and checks everything else. */
export async function setNationalTeamPickAction(
  slug: string,
  athleteId: string,
  picked: boolean,
): Promise<{ error?: string }> {
  try {
    await setNationalTeamPick({
      nationalTeams: createSupabaseNationalTeamRepository(await getSessionClient()),
    }).execute({
      competitionSlug: String(slug),
      athleteId: String(athleteId),
      picked: picked === true,
    });
  } catch (error) {
    return { error: messages.errors[refusalCode(error)] };
  }
  // The card of the competition page counts the picks, also when the player goes back to it.
  revalidatePath(`/competitions/${String(slug)}`);
  return {};
}
