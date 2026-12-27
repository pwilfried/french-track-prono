"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError } from "@/application/errors";
import {
  answerPentathlon,
  searchPentathlonAthletes,
  type PentathlonAthlete,
} from "@/application/pentathlon";
import { createSupabasePentathlonRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { refusalCode } from "../../../suspension";

const ports = async () => ({
  pentathlons: createSupabasePentathlonRepository(await getSessionClient()),
});

/** Saves one answer (#1833); the database knows who asks and checks everything else. */
export async function answerPentathlonAction(
  slug: string,
  questionId: string,
  answer: string,
): Promise<{ error?: string }> {
  try {
    await answerPentathlon(await ports()).execute({
      questionId: String(questionId),
      answer: String(answer),
    });
  } catch (error) {
    return { error: messages.errors[refusalCode(error)] };
  }
  // The card of the competition page counts the answers, also when the player goes back to it.
  revalidatePath(`/competitions/${String(slug)}`);
  return {};
}

/** « Nom ou pays »: the athletes entered in the competition. */
export async function searchPentathlonAthletesAction(
  slug: string,
  query: string,
): Promise<{ athletes: PentathlonAthlete[] } | { error: string }> {
  try {
    return {
      athletes: await searchPentathlonAthletes(await ports()).execute({
        competitionSlug: String(slug),
        query: String(query),
      }),
    };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: messages.errors[error.code] };
    throw error;
  }
}
