"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import {
  PentathlonCheckError,
  publishPentathlon,
  savePentathlon,
} from "@/application/pentathlon-admin";
import {
  PENTATHLON_SIZE,
  type PentathlonAnswerType,
  type PentathlonDraft,
} from "@/domain/pentathlon";
import { createSupabasePentathlonAdminRepository } from "@/infra";

import { formText, formTexts } from "../../../../form-data";
import { messages } from "../../../../messages.fr";
import { adminOnly } from "../../../guard";

export type PentathlonFormState = { error?: string; saved?: boolean };

/** A number typed by the admin (« 1 000 » included); NaN when it is not one. */
const typedNumber = (value: string) =>
  value.trim() === "" ? Number.NaN : Number(value.replace(/[\s  ]/g, ""));

/** The five questions of the form, in order (fields `label-0` … `choice-4`). */
function draftOf(data: FormData): PentathlonDraft {
  return {
    opensOn: formText(data, "opensOn"),
    questions: Array.from({ length: PENTATHLON_SIZE }, (_, i) => {
      // An unknown type is refused by the domain check.
      const answerType = formText(data, `type-${i}`) as PentathlonAnswerType;
      return {
        label: formText(data, `label-${i}`),
        answerType,
        help: formText(data, `help-${i}`),
        choices: formTexts(data, `choice-${i}`),
        points: typedNumber(formText(data, `points-${i}`)),
        pointsPerGap: answerType === "number" ? typedNumber(formText(data, `gap-${i}`)) : null,
      };
    }),
  };
}

/**
 * The pentathlon form (#2339): « Enregistrer le brouillon », « Publier le pentathlon » (saves what
 * is on screen, then freezes it) and « Voir comme un joueur » (saves, then opens the preview).
 */
export async function pentathlonAction(
  _: PentathlonFormState,
  data: FormData,
): Promise<PentathlonFormState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  const intent = formText(data, "intent");
  const ports = { pentathlons: createSupabasePentathlonAdminRepository(client) };
  const draft = draftOf(data);
  try {
    if (intent === "publish") {
      await publishPentathlon(ports).execute({ competitionSlug: slug, draft });
    } else {
      await savePentathlon(ports).execute({ competitionSlug: slug, draft });
    }
  } catch (error) {
    if (error instanceof UseCaseError) {
      const text = messages.errors[error.code];
      return {
        error:
          error instanceof PentathlonCheckError && error.position
            ? messages.adminPentathlon.atQuestion(error.position, text)
            : text,
      };
    }
    throw error;
  }
  const page = `/admin/competitions/${slug}/pentathlon`;
  revalidatePath(page);
  revalidatePath(`/admin/competitions/${slug}`);
  if (intent === "publish") redirect(`${page}?publie=1`);
  if (intent === "preview") redirect(`${page}?apercu=1`);
  return { saved: true };
}
