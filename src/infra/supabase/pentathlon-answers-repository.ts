import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { PentathlonAnswersRepository } from "@/application/pentathlon-answers";
import type { DisciplineFamily } from "@/domain/discipline";
import type { PentathlonAnswerType } from "@/domain/pentathlon";

type AthleteRow = { id: string; name: string; country_code: string };
type SheetRow = {
  lock_at: string;
  ranked_at: string | null;
  players: number;
  questions: {
    id: string;
    label: string;
    answer_type: PentathlonAnswerType;
    help: string | null;
    choices: string[] | null;
    points: number;
    points_per_gap: number | null;
    right_answers: string[] | null;
    given: string[];
  }[];
  athletes: AthleteRow[];
  finals: {
    family: DisciplineFamily | null;
    starts_at: string;
    medallists: (AthleteRow & { rank: number; team: boolean })[];
  }[];
};

/** The codes of the functions (supabase/migrations/…_pentathlon_right_answers.sql). */
const CODES: Record<string, ErrorCode> = {
  "42501": "NOT_ADMIN",
  FT004: "COMPETITION_NOT_FOUND",
  FT107: "PENTATHLON_NOT_FOUND",
  FT110: "PENTATHLON_RIGHT_ANSWER_INVALID",
  FT111: "PENTATHLON_STILL_OPEN",
  FT112: "PENTATHLON_ANSWERS_MISSING",
};

const refuse = (error: { code?: string }): never => {
  throw new UseCaseError(CODES[error.code ?? ""] ?? "PENTATHLON_ANSWERS_UNAVAILABLE", {
    cause: error.code,
  });
};

const athleteOf = (row: AthleteRow) => ({
  athleteId: row.id,
  name: row.name,
  countryCode: row.country_code,
});

/** The right answers of a pentathlon (#2340), through the admin functions. */
export function createSupabasePentathlonAnswersRepository(
  client: SupabaseClient,
): PentathlonAnswersRepository {
  return {
    async find(competitionSlug) {
      const { data, error } = await client.rpc("admin_pentathlon_answers", {
        p_slug: competitionSlug,
      });
      if (error) return refuse(error);
      const row = data as SheetRow | null;
      if (!row) return null;
      return {
        lockAt: row.lock_at,
        rankedAt: row.ranked_at,
        players: row.players,
        questions: row.questions.map((q) => ({
          id: q.id,
          label: q.label,
          answerType: q.answer_type,
          help: q.help,
          choices: q.choices,
          points: q.points,
          pointsPerGap: q.points_per_gap,
          rightAnswers: q.right_answers,
          given: q.given,
        })),
        athletes: row.athletes.map(athleteOf),
        finals: row.finals.map((f) => ({
          family: f.family,
          startsAt: f.starts_at,
          medallists: f.medallists.map((m) => ({ ...athleteOf(m), rank: m.rank, team: m.team })),
        })),
      };
    },
    async validate(questionId, rightAnswers, points) {
      const { error } = await client.rpc("admin_validate_pentathlon_answer", {
        p_question: questionId,
        p_answers: rightAnswers,
        p_points: points,
      });
      if (error) refuse(error);
    },
    async rank(competitionSlug) {
      const { error } = await client.rpc("admin_rank_pentathlon", { p_slug: competitionSlug });
      if (error) refuse(error);
    },
  };
}
