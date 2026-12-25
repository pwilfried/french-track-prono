import { messages } from "@/app/messages.fr";
import { nationName } from "@/domain/nation";
import type { PentathlonFamily } from "@/domain/pentathlon-answer";
import type { PentathlonQuestion } from "@/domain/pentathlon";

const text = messages.pentathlon;

/** An answer as it is read; an athlete's name comes from the caller. */
export function answerText(question: Pick<PentathlonQuestion, "answerType">, answer: string) {
  switch (question.answerType) {
    case "country":
      return nationName(answer);
    case "family":
      return answer === "none"
        ? text.noFamily
        : messages.band.families[answer as Exclude<PentathlonFamily, "none">];
    case "yes_no":
      return text.yesNo[answer as keyof typeof text.yesNo];
    default:
      return answer;
  }
}
