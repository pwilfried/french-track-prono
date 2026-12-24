"use server";

import { revalidatePath } from "next/cache";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { applySuggestedPrices } from "@/application/list-athletes";
import { getManagerRules, setManagerRules } from "@/application/manager-rules";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseManagerRuleRepository,
} from "@/infra";

import { currentDay } from "../../competition";
import { adminOnly } from "../guard";
import { parseManagerRulesForm } from "./parse-form";

export type ManagerRulesState = { error?: ErrorCode; saved?: boolean };

export async function saveManagerRulesAction(
  _: ManagerRulesState,
  data: FormData,
): Promise<ManagerRulesState> {
  const { client } = await adminOnly();
  try {
    await setManagerRules({
      rules: createSupabaseManagerRuleRepository(client),
      athletes: createSupabaseAthleteAdminRepository(client),
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute(parseManagerRulesForm(data));
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/manager");
  return { saved: true };
}

export type ApplyPricesState =
  { error: ErrorCode } | { updated: number; frozen: number; at: string };

/**
 * Applies the suggested price to every athlete (#1265), except those bought in a league still
 * running; the database writes one line in the Historique.
 */
export async function applyManagerPricesAction(): Promise<ApplyPricesState> {
  const { client } = await adminOnly();
  try {
    const [disciplines, rules] = await Promise.all([
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      getManagerRules({ rules: createSupabaseManagerRuleRepository(client) }).execute(),
    ]);
    const { updated, frozen } = await applySuggestedPrices({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ disciplines, pricing: rules.rules.pricing, today: currentDay() });
    revalidatePath("/admin/manager/cotes");
    revalidatePath("/admin/athletes");
    return { updated, frozen, at: new Date().toISOString() };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}
