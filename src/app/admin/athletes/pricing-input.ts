import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import type { PricingInput } from "@/application/list-athletes";
import { getManagerRules } from "@/application/manager-rules";
import { createSupabaseDisciplineRepository, createSupabaseManagerRuleRepository } from "@/infra";

import { currentDay } from "../../competition";
import type { adminOnly } from "../guard";

/** The disciplines and Manager pricing rules a price is worked out on; null when unavailable. */
export async function pricingInput(
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
): Promise<PricingInput | null> {
  try {
    const [disciplines, rules] = await Promise.all([
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      getManagerRules({ rules: createSupabaseManagerRuleRepository(client) }).execute(),
    ]);
    const pricing = rules.rules.pricing;
    return pricing ? { disciplines, pricing, today: currentDay() } : null;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return null;
  }
}
