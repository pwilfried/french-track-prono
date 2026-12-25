"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { publishNationalTeam, saveNationalTeam } from "@/application/national-team-admin";
import { parisToUtc } from "@/domain/competition";
import { NATIONAL_TEAM_PLACES, type NationalTeamRules } from "@/domain/national-team";
import { createSupabaseNationalTeamAdminRepository } from "@/infra";

import { formText, typedNumber } from "../../../../form-data";
import { messages } from "../../../../messages.fr";
import { adminOnly } from "../../../guard";

export type NationalTeamFormState = { error?: string; saved?: boolean };

/** The instant of a time typed in Paris time; empty (refused by the domain) when it is not one. */
function typedInstant(local: string): string {
  return Number.isNaN(Date.parse(`${local}:00Z`)) ? "" : parisToUtc(local);
}

function rulesOf(data: FormData): NationalTeamRules {
  const number = (name: string) => typedNumber(formText(data, name));
  return {
    opensOn: formText(data, "opensOn"),
    lockAt: typedInstant(formText(data, "lockAt")),
    teamSize: number("teamSize"),
    minPerGender: number("minPerGender"),
    selectionPoints: number("selectionPoints"),
    rareBonus: number("rareBonus"),
    rareBelowPercent: number("rareBelowPercent"),
    rareMinPlayers: number("rareMinPlayers"),
    finalPoints: Array.from({ length: NATIONAL_TEAM_PLACES }, (_, i) => number(`final-${i + 1}`)),
  };
}

/**
 * The form of « Ma sélection » (#2342): « Enregistrer le brouillon », or « Publier Ma sélection »
 * (saves what is on screen, then freezes it).
 */
export async function nationalTeamAction(
  _: NationalTeamFormState,
  data: FormData,
): Promise<NationalTeamFormState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  const publishing = formText(data, "intent") === "publish";
  const ports = { nationalTeams: createSupabaseNationalTeamAdminRepository(client) };
  const input = { competitionSlug: slug, rules: rulesOf(data) };
  try {
    await (publishing ? publishNationalTeam(ports) : saveNationalTeam(ports)).execute(input);
  } catch (error) {
    if (error instanceof UseCaseError) return { error: messages.errors[error.code] };
    throw error;
  }
  const page = `/admin/competitions/${slug}/selection`;
  revalidatePath(page);
  revalidatePath(`/admin/competitions/${slug}`);
  if (publishing) redirect(`${page}?publie=1`);
  return { saved: true };
}
