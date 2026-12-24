"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { createSupabaseRewardsAdminReader, type WitnessPick } from "@/infra";

import { formText } from "../../form-data";
import { adminOnly } from "../guard";

export type PickState = { error?: ErrorCode; outcome?: WitnessPick };

/** Picks the account of the Témoin d'or among the team (#1315); the database logs the change. */
export async function pickWitnessAction(_: PickState, data: FormData): Promise<PickState> {
  const { client } = await adminOnly();
  const user = formText(data, "account");
  if (!/^[0-9a-f-]{36}$/i.test(user)) return { error: "TROPHIES_UNAVAILABLE" };
  try {
    const outcome = await createSupabaseRewardsAdminReader(client).pickWitness(
      user,
      data.get("correct") === "on",
    );
    revalidatePath("/admin/temoin-or");
    return { outcome };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}
