"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { setScoringRule } from "@/application/scoring-rules";
import { createSupabaseScoringRuleRepository } from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";

export type RuleState = { error?: ErrorCode; saved?: boolean };

export async function saveRuleAction(_: RuleState, data: FormData): Promise<RuleState> {
  const { client } = await adminOnly();
  const value = formText(data, "value").trim().replace(",", ".");
  try {
    await setScoringRule({ rules: createSupabaseScoringRuleRepository(client) }).execute({
      key: formText(data, "key"),
      // An empty field is no value: Number("") would be 0, which switches a bonus off.
      value: value === "" ? NaN : Number(value),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("scale");
  revalidatePath("/admin/bareme");
  return { saved: true };
}
