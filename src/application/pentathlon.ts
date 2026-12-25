import { nationCodesMatching } from "@/domain/nation";
import type { PentathlonQuestion } from "@/domain/pentathlon";

import { UseCaseError } from "./errors";

/** An athlete entered in the competition, for a question whose answer is an athlete. */
export type PentathlonAthlete = {
  athleteId: string;
  name: string;
  countryCode: string;
  /** Their events in this competition; empty before the start lists. */
  disciplines: string[];
};

export type AnsweredQuestion = PentathlonQuestion & {
  id: string;
  /** The player's own answer (src/domain/pentathlon-answer.ts); null without one. */
  answer: string | null;
  /** Who the answer is, when it is an athlete. */
  athlete: { name: string; countryCode: string } | null;
};

/** The pentathlon of a competition as the signed-in player reads it. */
export type MyPentathlon = {
  /** The start of the competition's first event: no answer from then on. */
  lockAt: string;
  questions: AnsweredQuestion[];
};

/** The longest search the database accepts. */
export const PENTATHLON_SEARCH_MAX = 40;

/**
 * Port: the signed-in player and the championship pentathlon (#1833), their own answers only.
 * Real adapter = Supabase (the player's session), fake = in memory.
 */
export interface PentathlonRepository {
  /** Null while the pentathlon is not open (none, a draft, before its opening). */
  find(competitionSlug: string): Promise<MyPentathlon | null>;
  /** Saves the answer to one question, or replaces it. */
  answer(questionId: string, answer: string): Promise<void>;
  /**
   * The first entered athletes whose name holds the search, or of one of these countries, the
   * best known first.
   */
  athletes(
    competitionSlug: string,
    query: string,
    countryCodes: string[],
  ): Promise<PentathlonAthlete[]>;
}

type Ports = { pentathlons: PentathlonRepository };

/** The pentathlon of a competition and whether it is locked; null while it is not open. */
export function getMyPentathlon(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      now: Date;
    }): Promise<(MyPentathlon & { locked: boolean }) | null> {
      const mine = await ports.pentathlons.find(input.competitionSlug);
      return mine && { ...mine, locked: Date.parse(mine.lockAt) <= input.now.getTime() };
    },
  };
}

/** Each answer is saved on its own; the database checks it, the opening and the lock. */
export function answerPentathlon(ports: Ports) {
  return {
    async execute(input: { questionId: string; answer: string }): Promise<void> {
      if (!input.answer) throw new UseCaseError("PENTATHLON_ANSWER_INVALID");
      await ports.pentathlons.answer(input.questionId, input.answer);
    },
  };
}

/** « Nom ou pays »: the entered athletes a player can answer with. */
export function searchPentathlonAthletes(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; query: string }): Promise<PentathlonAthlete[]> {
      const query = input.query.trim().slice(0, PENTATHLON_SEARCH_MAX);
      return ports.pentathlons.athletes(input.competitionSlug, query, nationCodesMatching(query));
    },
  };
}
