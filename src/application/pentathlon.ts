import { nationCodesMatching } from "@/domain/nation";
import type { Bib } from "@/domain/bib";
import type { PentathlonQuestion } from "@/domain/pentathlon";
import { currentLead, type ChampionshipFinal } from "@/domain/pentathlon-result";

import { UseCaseError } from "./errors";
import { peopleOf, type People } from "./pentathlon-answers";
import { readRankingPage } from "./ranking-page";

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
  /** The right answers (several on a tie), once the admin validated them; null until then. */
  rightAnswers: string[] | null;
  /** The points this answer gave the player; null before the validation, or without an answer. */
  awarded: number | null;
};

/** The pentathlon of a competition as the signed-in player reads it. */
export type MyPentathlon = {
  /** The start of the competition's first event: no answer from then on. */
  lockAt: string;
  /** When the final ranking was computed: the pentathlon is over; null until then. */
  rankedAt: string | null;
  questions: AnsweredQuestion[];
  /** Who the athletes among the right answers are. */
  athletes: { athleteId: string; name: string; countryCode: string }[];
  /** The podiums so far; none before the lock. */
  finals: ChampionshipFinal[];
};

/** A question as the player follows it (#2341). */
export type FollowedQuestion = AnsweredQuestion & {
  /**
   * What is in front in the results so far (several on a tie, none before a first medal), for a
   * question still running; null when the results do not say, or once it is validated.
   */
  lead: string[] | null;
};

/** A player of the ranking of a pentathlon: never their id, nor their answers. */
export type PentathlonRankedLine = {
  /** Place in the list, from 1: tied players are listed by pseudo. */
  line: number;
  rank: number;
  pseudo: string;
  bib: Bib;
  points: number;
  /** The reader's own line. */
  isMe: boolean;
};
export type PentathlonRanking = { players: number; lines: PentathlonRankedLine[] };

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
  /**
   * The players ranked `offset + 1` to `offset + limit` on the points of this pentathlon only, plus
   * the reader's own line; empty until a first answer is validated.
   */
  ranking(
    competitionSlug: string,
    range: { offset: number; limit: number },
  ): Promise<PentathlonRanking>;
}

type Ports = { pentathlons: PentathlonRepository };

/** The pentathlon of a competition and whether it is locked; null while it is not open. */
export function getMyPentathlon(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; now: Date }): Promise<{
      lockAt: string;
      locked: boolean;
      rankedAt: string | null;
      questions: FollowedQuestion[];
      people: People;
    } | null> {
      const mine = await ports.pentathlons.find(input.competitionSlug);
      if (!mine) return null;
      const locked = Date.parse(mine.lockAt) <= input.now.getTime();
      return {
        lockAt: mine.lockAt,
        locked,
        rankedAt: mine.rankedAt,
        questions: mine.questions.map((q) => ({
          ...q,
          lead: locked && !q.rightAnswers ? (currentLead(q, mine.finals)?.answers ?? null) : null,
        })),
        people: peopleOf(mine.finals, mine.athletes),
      };
    },
  };
}

/** How many players the pentathlon page shows before « Voir le classement ». */
const PODIUM = 3;

/** The first three of a pentathlon and the reader's own line (#2341). */
export function getPentathlonPodium(ports: Ports) {
  return {
    execute: (input: { competitionSlug: string }): Promise<PentathlonRanking> =>
      ports.pentathlons.ranking(input.competitionSlug, { offset: 0, limit: PODIUM }),
  };
}

/** A page of the ranking of a pentathlon, with the reader's own line; past the end, the last one. */
export function getPentathlonRankingPage(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; page: number }) {
      const { page, pages, found } = await readRankingPage(input.page, (range) =>
        ports.pentathlons.ranking(input.competitionSlug, range),
      );
      return { page, pages, ...found };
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
