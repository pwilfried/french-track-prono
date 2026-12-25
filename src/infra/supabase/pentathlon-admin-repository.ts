import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { AdminPentathlon, PentathlonAdminRepository } from "@/application/pentathlon-admin";
import type { PentathlonAnswerType } from "@/domain/pentathlon";

type PentathlonRow = {
  opens_on: string;
  published_at: string | null;
  lock_at: string | null;
  questions: {
    label: string;
    answer_type: PentathlonAnswerType;
    help: string | null;
    choices: string[] | null;
    points: number;
    points_per_gap: number | null;
  }[];
};

/** The codes of the pentathlon functions (supabase/migrations/…_pentathlon_questions.sql). */
const CODES: Record<string, ErrorCode> = {
  "42501": "NOT_ADMIN",
  FT004: "COMPETITION_NOT_FOUND",
  FT103: "PENTATHLON_PUBLISHED",
  FT104: "PENTATHLON_INCOMPLETE",
  FT105: "PENTATHLON_CHOICES_INVALID",
  FT106: "PENTATHLON_OPENING_INVALID",
  FT107: "PENTATHLON_NOT_FOUND",
  // A bound of `bonus_questions` broken (points, text, type): checked by the domain first.
  "23514": "PENTATHLON_POINTS_INVALID",
};

const refuse = (error: { code?: string; message?: string }): never => {
  throw new UseCaseError(CODES[error.code ?? ""] ?? "PENTATHLON_UNAVAILABLE", {
    cause: error.code,
  });
};

/** The pentathlon of a competition in the back-office (#2339), through the admin functions. */
export function createSupabasePentathlonAdminRepository(
  client: SupabaseClient,
): PentathlonAdminRepository {
  return {
    async find(competitionSlug) {
      const { data, error } = await client.rpc("admin_pentathlon", { p_slug: competitionSlug });
      if (error) return refuse(error);
      const row = data as PentathlonRow | null;
      if (!row) return null;
      return {
        opensOn: row.opens_on,
        publishedAt: row.published_at,
        lockAt: row.lock_at,
        questions: row.questions.map((q) => ({
          label: q.label,
          answerType: q.answer_type,
          help: q.help,
          choices: q.choices,
          points: q.points,
          pointsPerGap: q.points_per_gap,
        })),
      } satisfies AdminPentathlon;
    },
    async save(competitionSlug, draft) {
      const { error } = await client.rpc("admin_save_pentathlon", {
        p_slug: competitionSlug,
        p_opens_on: draft.opensOn,
        p_questions: draft.questions.map((q) => ({
          label: q.label,
          answer_type: q.answerType,
          help: q.help,
          choices: q.choices,
          points: q.points,
          points_per_gap: q.pointsPerGap,
        })),
      });
      if (error) refuse(error);
    },
    async publish(competitionSlug) {
      const { error } = await client.rpc("admin_publish_pentathlon", { p_slug: competitionSlug });
      if (error) refuse(error);
    },
  };
}
