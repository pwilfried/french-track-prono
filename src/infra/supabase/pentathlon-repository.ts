import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { PentathlonRepository } from "@/application/pentathlon";
import type { PentathlonAnswerType } from "@/domain/pentathlon";

type MyPentathlonRow = {
  lock_at: string;
  questions: {
    id: string;
    label: string;
    answer_type: PentathlonAnswerType;
    help: string | null;
    choices: string[] | null;
    points: number;
    points_per_gap: number | null;
    answer: string | null;
    athlete: { name: string; country_code: string } | null;
  }[];
};

type AthleteRow = { id: string; name: string; country_code: string; disciplines: string[] };

/** The codes of the player's functions (supabase/migrations/…_pentathlon_answers.sql). */
const CODES: Record<string, ErrorCode> = {
  FT014: "ACCOUNT_BLOCKED",
  FT108: "PENTATHLON_NOT_OPEN",
  FT109: "PENTATHLON_LOCKED",
  FT110: "PENTATHLON_ANSWER_INVALID",
  // Not the id of a question.
  "22P02": "PENTATHLON_NOT_OPEN",
};

const refuse = (error: { code?: string }, fallback: ErrorCode): never => {
  throw new UseCaseError(CODES[error.code ?? ""] ?? fallback, { cause: error.code });
};

/** The player's pentathlon (#1833), through the functions that know who asks. */
export function createSupabasePentathlonRepository(client: SupabaseClient): PentathlonRepository {
  return {
    async find(competitionSlug) {
      const { data, error } = await client.rpc("my_pentathlon", { p_slug: competitionSlug });
      if (error) return refuse(error, "PENTATHLON_UNREADABLE");
      const row = data as MyPentathlonRow | null;
      if (!row) return null;
      return {
        lockAt: row.lock_at,
        questions: row.questions.map((q) => ({
          id: q.id,
          label: q.label,
          answerType: q.answer_type,
          help: q.help,
          choices: q.choices,
          points: q.points,
          pointsPerGap: q.points_per_gap,
          answer: q.answer,
          athlete: q.athlete && { name: q.athlete.name, countryCode: q.athlete.country_code },
        })),
      };
    },
    async answer(questionId, answer) {
      const { error } = await client.rpc("answer_pentathlon", {
        p_question: questionId,
        p_answer: answer,
      });
      if (error) refuse(error, "PENTATHLON_ANSWER_UNSAVED");
    },
    async athletes(competitionSlug, query, countryCodes) {
      const { data, error } = await client.rpc("pentathlon_athletes", {
        p_slug: competitionSlug,
        p_query: query,
        p_countries: countryCodes,
      });
      if (error) return refuse(error, "ATHLETES_UNAVAILABLE");
      return ((data ?? []) as AthleteRow[]).map((a) => ({
        athleteId: a.id,
        name: a.name,
        countryCode: a.country_code,
        disciplines: a.disciplines,
      }));
    },
  };
}
