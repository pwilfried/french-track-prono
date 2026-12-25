import { animalOf } from "./band";
import type { DisciplineFamily } from "./discipline";
import type { PentathlonQuestion } from "./pentathlon";
import { isPentathlonAnswer } from "./pentathlon-answer";
import { plain } from "./start-list-import";

/**
 * The right answers of the championship pentathlon and their points (#2340, boards/1833 overview
 * 8): what the results entered already say, checked by the admin, then the points of each answer.
 */

/** An athlete, or the relay team of a country, on the podium of a final. */
export type Medallist = {
  athleteId: string;
  name: string;
  countryCode: string;
  /** 1 to 3; a tie shares its rank. */
  rank: number;
  /** A relay team: its runners are not known. */
  team: boolean;
};

export type ChampionshipFinal = {
  family: DisciplineFamily | null;
  /** ISO 8601, UTC. */
  startsAt: string;
  /** Empty while the final has no result. */
  medallists: Medallist[];
};

/**
 * What the results say of a question: its right answers (several on a tie), or how many finals
 * without a result it still waits for.
 */
export type ProposedAnswers = { answers: string[] } | { waiting: number };

/**
 * The points of an answer: all of them when it is one of the right answers, else none; a number
 * loses points for each gap to the right one, never below zero.
 */
export function answerPoints(
  question: Pick<PentathlonQuestion, "answerType" | "points" | "pointsPerGap">,
  rightAnswers: readonly string[],
  answer: string,
): number {
  if (rightAnswers.includes(answer)) return question.points;
  if (question.answerType !== "number" || rightAnswers.length === 0) return 0;
  const gap = Math.min(...rightAnswers.map((right) => Math.abs(Number(right) - Number(answer))));
  return Math.max(0, question.points - gap * (question.pointsPerGap ?? 0));
}

/**
 * The right answers as stored, each once; null when there is none, one does not fit the question,
 * or there are several where only one can be right (a number, yes or no).
 */
export function checkRightAnswers(
  question: Pick<PentathlonQuestion, "answerType" | "choices">,
  answers: readonly string[],
): string[] | null {
  const once = [...new Set(answers)];
  const single = isSingleAnswer(question);
  if (once.length === 0 || (single && once.length > 1)) return null;
  return once.every((answer) => isPentathlonAnswer(question, answer)) ? once : null;
}

/** A number, yes or no: no tie is possible. */
export const isSingleAnswer = (question: Pick<PentathlonQuestion, "answerType">) =>
  question.answerType === "number" || question.answerType === "yes_no";

const FRANCE = "FRA";

/** The keys with the highest value, in alphabetical order. */
function best(totals: Map<string, number>): string[] {
  const top = Math.max(...totals.values());
  return [...totals].flatMap(([key, total]) => (total === top ? [key] : [])).sort();
}

/** The sum of `worth` (a medal, by default) for each key. */
function tally(
  medallists: Medallist[],
  key: (m: Medallist) => string,
  worth: (m: Medallist) => number = () => 1,
) {
  const totals = new Map<string, number>();
  for (const m of medallists) totals.set(key(m), (totals.get(key(m)) ?? 0) + worth(m));
  return totals;
}

/** Gold before silver before bronze: more of one metal always beats any number of the next. */
const METAL_WORTH = [1_000_000, 1_000, 1];

/**
 * What the results say of a question so far: the answers in front (several on a tie, none before a
 * first medal) and how many finals without a result may still change them.
 */
export type CurrentLead = { answers: string[]; waiting: number };

/** The family of the first French medal, known before the last final is run. */
function firstFrenchFamily(finals: readonly ChampionshipFinal[]): CurrentLead | null {
  const french = finals.filter((f) => f.medallists.some((m) => m.countryCode === FRANCE));
  const first = Math.min(...french.map((f) => Date.parse(f.startsAt)));
  const waiting = finals.filter(
    (f) => f.medallists.length === 0 && Date.parse(f.startsAt) <= first,
  ).length;
  if (waiting > 0) return { answers: [], waiting };
  if (french.length === 0) return { answers: ["none"], waiting };
  const animals = french
    .filter((f) => Date.parse(f.startsAt) === first)
    .map((f) => f.family && animalOf(f.family));
  // A relay belongs to no family: the admin decides.
  const known = animals.filter((animal) => animal !== null);
  return known.length === animals.length ? { answers: [...new Set(known)], waiting } : null;
}

/**
 * Where the questions proposed by default stand after these results. The text of a question is
 * free, so its type and its words must both say it is one of them: a medal of any metal, for
 * France or not. Null: the app does not know.
 */
export function currentLead(
  question: Pick<PentathlonQuestion, "answerType" | "label">,
  finals: readonly ChampionshipFinal[],
): CurrentLead | null {
  const label = plain(question.label);
  const about = (word: RegExp) => word.test(label);
  if (finals.length === 0 || !about(/medaille/) || about(/\b(or|argent|bronze)\b/)) return null;
  const ofFrance = about(/\bfranc(e|aise?s?)\b/);
  if (question.answerType === "family") {
    return ofFrance && about(/\bpremiere/) ? firstFrenchFamily(finals) : null;
  }

  const medallists = finals.flatMap((f) => f.medallists);
  let answers: string[];
  switch (question.answerType) {
    case "number":
      if (!ofFrance) return null;
      answers = [String(medallists.filter((m) => m.countryCode === FRANCE).length)];
      break;
    case "country":
      if (ofFrance) return null;
      answers = best(
        tally(
          medallists,
          (m) => m.countryCode,
          (m) => METAL_WORTH[m.rank - 1] ?? 0,
        ),
      );
      break;
    case "athlete":
      if (ofFrance) return null;
      answers = best(
        tally(
          medallists.filter((m) => !m.team),
          (m) => m.athleteId,
        ),
      );
      break;
    default:
      return null;
  }
  return { answers, waiting: finals.filter((f) => f.medallists.length === 0).length };
}

/** The answers the results give once no final can change them; null: the admin types the answer. */
export function proposeAnswers(
  question: Pick<PentathlonQuestion, "answerType" | "label">,
  finals: readonly ChampionshipFinal[],
): ProposedAnswers | null {
  const lead = currentLead(question, finals);
  if (!lead) return null;
  if (lead.waiting > 0) return { waiting: lead.waiting };
  return lead.answers.length > 0 ? { answers: lead.answers } : null;
}
