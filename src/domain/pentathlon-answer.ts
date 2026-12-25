import { ANIMALS, BAND_ORDER, type Animal } from "./band";
import type { PentathlonQuestion } from "./pentathlon";

/**
 * A player's answer to a question of the championship pentathlon (#1833), as the database stores
 * it (`answer_pentathlon`): a number without leading zero, the text of a choice, a country code,
 * an athlete's id, the animal of a family or `none`, `yes` or `no`.
 */

export const PENTATHLON_NUMBER_MAX = 999;
/** A family question: the seven families of the band, then none of them. */
export type PentathlonFamily = Animal | "none";
export const PENTATHLON_FAMILIES: readonly PentathlonFamily[] = [...BAND_ORDER, "none"];
export const PENTATHLON_YES_NO = ["yes", "no"] as const;
/** The countries shown first (boards/1833 overview 2); the others are in the full list. */
export const PENTATHLON_FIRST_COUNTRIES = ["USA", "KEN", "JAM", "ETH", "CHN", "GBR", "FRA"];

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * True when the text answers the question. Whether an athlete is entered in the competition is
 * for the database to say.
 */
export function isPentathlonAnswer(
  question: Pick<PentathlonQuestion, "answerType" | "choices">,
  answer: string,
): boolean {
  switch (question.answerType) {
    case "number":
      return /^(0|[1-9]\d*)$/.test(answer) && Number(answer) <= PENTATHLON_NUMBER_MAX;
    case "choice":
      return question.choices?.includes(answer) ?? false;
    case "country":
      return /^[A-Z]{3}$/.test(answer);
    case "athlete":
      return UUID.test(answer);
    case "family":
      return answer === "none" || (ANIMALS as readonly string[]).includes(answer);
    case "yes_no":
      return (PENTATHLON_YES_NO as readonly string[]).includes(answer);
  }
}

/** The number one step away from an answer (none counts as 0), kept within its bounds. */
export function steppedNumber(answer: string | null, step: 1 | -1): string {
  const next = Number(answer ?? 0) + step;
  return String(Math.min(PENTATHLON_NUMBER_MAX, Math.max(0, next)));
}

/** How many questions still have no answer. */
export const missingAnswers = (answers: readonly (string | null)[]) =>
  answers.filter((a) => a === null).length;

/** The first question without an answer (from 0), or null once all are answered. */
export function firstUnanswered(answers: readonly (string | null)[]): number | null {
  const index = answers.indexOf(null);
  return index < 0 ? null : index;
}
