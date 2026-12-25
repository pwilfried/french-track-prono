import { isLocked } from "@/domain/championship-game";
import type { PentathlonQuestion } from "@/domain/pentathlon";
import {
  answerPoints,
  checkRightAnswers,
  proposeAnswers,
  type ChampionshipFinal,
  type ProposedAnswers,
} from "@/domain/pentathlon-result";

import { UseCaseError } from "./errors";

/** A published question as the admin validates it. */
export type QuestionToValidate = PentathlonQuestion & {
  id: string;
  /** Written as the players' answers; several on a tie; null until validated. */
  rightAnswers: string[] | null;
  /** Every different answer the players gave, without saying who. */
  given: string[];
};

/** The published pentathlon of a competition, its answers and what the results say. */
export type PentathlonAnswerSheet = {
  /** No right answer before it: the players can still answer. */
  lockAt: string;
  /** When the final ranking was first computed. */
  rankedAt: string | null;
  /** The players who answered one question at least. */
  players: number;
  questions: QuestionToValidate[];
  /** Who the validated athletes are. */
  athletes: { athleteId: string; name: string; countryCode: string }[];
  finals: ChampionshipFinal[];
};

/**
 * Port: the right answers of a pentathlon (#2340). Admin with a second factor only. Real adapter =
 * Supabase, fake = in memory.
 */
export interface PentathlonAnswersRepository {
  /** Null while no pentathlon is published for the competition. */
  find(competitionSlug: string): Promise<PentathlonAnswerSheet | null>;
  /** Stores the right answers and, at once, the points of each answer given. */
  validate(
    questionId: string,
    rightAnswers: string[],
    points: Record<string, number>,
  ): Promise<void>;
  /** Marks the final ranking as computed; again, it changes nothing. */
  rank(competitionSlug: string): Promise<void>;
}

type Ports = { answers: PentathlonAnswersRepository };

/** Who an athlete is, by id: an answer only holds the id. */
export type People = Record<string, { name: string; countryCode: string }>;

type Named = { athleteId: string; name: string; countryCode: string };

/** The medallists and the athletes among the right answers, by id. */
export const peopleOf = (finals: readonly ChampionshipFinal[], athletes: readonly Named[]) =>
  Object.fromEntries(
    [...finals.flatMap((f): Named[] => f.medallists), ...athletes].map(
      ({ athleteId, name, countryCode }) => [athleteId, { name, countryCode }],
    ),
  ) as People;

/**
 * « Les réponses »: each question with its right answers, or the ones the results give; null while
 * no pentathlon is published.
 */
export function getPentathlonAnswers(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; now: Date }): Promise<{
      locked: boolean;
      rankedAt: string | null;
      players: number;
      toValidate: number;
      questions: (QuestionToValidate & { proposed: ProposedAnswers | null })[];
      people: People;
    } | null> {
      const sheet = await ports.answers.find(input.competitionSlug);
      if (!sheet) return null;
      return {
        locked: isLocked(sheet.lockAt, input.now),
        rankedAt: sheet.rankedAt,
        players: sheet.players,
        toValidate: sheet.questions.filter((q) => q.rightAnswers === null).length,
        questions: sheet.questions.map((q) => ({
          ...q,
          proposed: proposeAnswers(q, sheet.finals),
        })),
        people: peopleOf(sheet.finals, sheet.athletes),
      };
    },
  };
}

/** Stores the right answers of a question with the points they give to each answer. */
const store = (ports: Ports, question: QuestionToValidate, rightAnswers: string[]) =>
  ports.answers.validate(
    question.id,
    rightAnswers,
    Object.fromEntries(
      question.given.map((answer) => [answer, answerPoints(question, rightAnswers, answer)]),
    ),
  );

/**
 * « Valider », « Saisir » or « Corriger »: the players get their points at once. `ranked`: the final
 * ranking was already computed, so this correction moves it, and its trophy with it.
 */
export function validatePentathlonAnswer(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      questionId: string;
      answers: string[];
    }): Promise<{
      ranked: boolean;
    }> {
      const sheet = await ports.answers.find(input.competitionSlug);
      const question = sheet?.questions.find((q) => q.id === input.questionId);
      if (!question) throw new UseCaseError("PENTATHLON_NOT_FOUND");
      const rightAnswers = checkRightAnswers(question, input.answers);
      if (!rightAnswers) throw new UseCaseError("PENTATHLON_RIGHT_ANSWER_INVALID");
      await store(ports, question, rightAnswers);
      return { ranked: sheet?.rankedAt != null };
    },
  };
}

/**
 * « Calculer le classement final », once every answer is validated: the points of each question
 * again, then the ranking. Running it again changes nothing.
 */
export function rankPentathlon(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string }) {
      const sheet = await ports.answers.find(input.competitionSlug);
      if (!sheet) throw new UseCaseError("PENTATHLON_NOT_FOUND");
      const validated = sheet.questions.flatMap((question) =>
        question.rightAnswers ? [{ question, rightAnswers: question.rightAnswers }] : [],
      );
      if (validated.length < sheet.questions.length) {
        throw new UseCaseError("PENTATHLON_ANSWERS_MISSING");
      }
      for (const { question, rightAnswers } of validated) {
        await store(ports, question, rightAnswers);
      }
      await ports.answers.rank(input.competitionSlug);
    },
  };
}
