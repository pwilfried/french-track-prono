import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { PentathlonRepository } from "@/application/pentathlon";
import type { PentathlonAnswerType } from "@/domain/pentathlon";

import { rankingOf, type RankedRow } from "./championship-ranking-rows";
import { athleteOf, finalOf, type AthleteRow, type FinalRow } from "./pentathlon-rows";

type MyPentathlonRow = {
  lock_at: string;
  ranked_at: string | null;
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
    right_answers: string[] | null;
    points_awarded: number | null;
  }[];
  people: AthleteRow[];
  finals: FinalRow[];
};

/** The codes of the player's functions (supabase/migrations/…_pentathlon_answers.sql, …_ranking.sql). */
const CODES: Record<string, ErrorCode> = {
  FT014: "ACCOUNT_SUSPENDED",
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
        rankedAt: row.ranked_at,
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
          rightAnswers: q.right_answers,
          awarded: q.points_awarded,
        })),
        athletes: row.people.map(athleteOf),
        finals: row.finals.map(finalOf),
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
      return ((data ?? []) as (AthleteRow & { disciplines: string[] })[]).map((a) => ({
        ...athleteOf(a),
        disciplines: a.disciplines,
      }));
    },
    async ranking(competitionSlug, { offset, limit }) {
      const { data, error } = await client.rpc("pentathlon_ranking", {
        p_slug: competitionSlug,
        p_offset: offset,
        p_limit: limit,
      });
      if (error) return refuse(error, "RANKING_UNAVAILABLE");
      return rankingOf((data ?? []) as RankedRow[]);
    },
  };
}
