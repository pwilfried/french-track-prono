"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import {
  PentathlonCheckError,
  publishPentathlon,
  savePentathlon,
} from "@/application/pentathlon-admin";
import { rankPentathlon, validatePentathlonAnswer } from "@/application/pentathlon-answers";
import {
  PENTATHLON_SIZE,
  type PentathlonAnswerType,
  type PentathlonDraft,
} from "@/domain/pentathlon";
import { competitionSeason } from "@/domain/season";
import {
  createSupabasePentathlonAdminRepository,
  createSupabasePentathlonAnswersRepository,
} from "@/infra";

import { formText, formTexts } from "../../../../form-data";
import { messages } from "../../../../messages.fr";
import { findCompetition, loadSeasonCutover } from "../../../../competition";
import { adminOnly } from "../../../guard";
import { redrawAtOnce } from "../../../trophees/redraw";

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

/** The trophy follows the final ranking at once (#2341). */
async function drawTrophy(client: SupabaseClient, slug: string) {
  const [competition, cutover] = await Promise.all([findCompetition(slug), loadSeasonCutover()]);
  if (competition) await redrawAtOnce(client, competitionSeason(competition, cutover));
}

/** Runs a step of the right answers, then shows the page with its outcome (`query` once done). */
async function answersStep(
  slug: string,
  step: () => Promise<void>,
  query: { done: string; refused?: string },
): Promise<never> {
  const page = `/admin/competitions/${slug}/pentathlon`;
  let shown = query.done;
  try {
    await step();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    shown = `${query.refused ? `${query.refused}&` : ""}erreur=${error.code}`;
  }
  revalidatePath(page);
  redirect(`${page}?${shown}`);
}

/**
 * « Valider » a proposed answer, or the one typed in the form of a question (#2340): every player
 * gets their points at once. A refused form stays open, on its question.
 */
export async function validateAnswerAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  const position = formText(data, "position");
  await answersStep(
    slug,
    async () => {
      const { ranked } = await validatePentathlonAnswer({
        answers: createSupabasePentathlonAnswersRepository(client),
      }).execute({
        competitionSlug: slug,
        questionId: formText(data, "question"),
        answers: formTexts(data, "answer").map((answer) => answer.trim()),
      });
      if (ranked) await drawTrophy(client, slug);
    },
    {
      done: "valide=1",
      refused: position ? `question=${encodeURIComponent(position)}` : undefined,
    },
  );
}

/** « Calculer le classement final » (#2340). */
export async function rankPentathlonAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  await answersStep(
    slug,
    async () => {
      await rankPentathlon({
        answers: createSupabasePentathlonAnswersRepository(client),
      }).execute({ competitionSlug: slug });
      await drawTrophy(client, slug);
    },
    { done: "classement=1" },
  );
}
