import { UseCaseError } from "@/application/errors";
import type {
  PentathlonAnswerSheet,
  PentathlonAnswersRepository,
} from "@/application/pentathlon-answers";
import { checkRightAnswers } from "@/domain/pentathlon-result";

/**
 * Test double of the PentathlonAnswersRepository port, with the rules of the database: admin only;
 * a published pentathlon whose first event has started; right answers that fit their question, an
 * athlete being entered in the competition; points for every answer given, within the question's;
 * no final ranking before every answer is validated.
 */
export function createInMemoryPentathlonAnswersStore(fixture: {
  admins: string[];
  /** The published pentathlon of each competition; null: none published. */
  competitions: Record<
    string,
    (PentathlonAnswerSheet & { entered: PentathlonAnswerSheet["athletes"] }) | null
  >;
  now?: () => Date;
}) {
  const now = fixture.now ?? (() => new Date());
  const points = new Map<string, Record<string, number>>();
  return {
    /** The points stored for each answer to a question. */
    pointsOf: (questionId: string) => points.get(questionId) ?? {},
    session(userId: string): PentathlonAnswersRepository {
      const checkAdmin = () => {
        if (!fixture.admins.includes(userId)) throw new UseCaseError("NOT_ADMIN");
      };
      return {
        async find(slug) {
          checkAdmin();
          if (!Object.hasOwn(fixture.competitions, slug)) {
            throw new UseCaseError("COMPETITION_NOT_FOUND");
          }
          const found = fixture.competitions[slug];
          if (!found) return null;
          const { entered, ...sheet } = structuredClone(found);
          const right = new Set(sheet.questions.flatMap((q) => q.rightAnswers ?? []));
          return { ...sheet, athletes: entered.filter((a) => right.has(a.athleteId)) };
        },
        async validate(questionId, rightAnswers, given) {
          checkAdmin();
          const sheet = Object.values(fixture.competitions).find((s) =>
            s?.questions.some((q) => q.id === questionId),
          );
          const question = sheet?.questions.find((q) => q.id === questionId);
          if (!sheet || !question) throw new UseCaseError("PENTATHLON_NOT_FOUND");
          if (new Date(sheet.lockAt) > now()) throw new UseCaseError("PENTATHLON_STILL_OPEN");
          const fits =
            checkRightAnswers(question, rightAnswers)?.length === rightAnswers.length &&
            (question.answerType !== "athlete" ||
              rightAnswers.every((id) => sheet.entered.some((a) => a.athleteId === id)));
          if (!fits) throw new UseCaseError("PENTATHLON_RIGHT_ANSWER_INVALID");
          const bounded = (p: number | undefined) =>
            p !== undefined && Number.isInteger(p) && p >= 0 && p <= question.points;
          if (!question.given.every((answer) => bounded(given[answer]))) {
            throw new UseCaseError("PENTATHLON_ANSWERS_UNAVAILABLE");
          }
          points.set(questionId, { ...given });
          question.rightAnswers = [...rightAnswers];
        },
        async rank(slug) {
          checkAdmin();
          const sheet = fixture.competitions[slug];
          if (!sheet) throw new UseCaseError("PENTATHLON_NOT_FOUND");
          if (sheet.questions.some((q) => q.rightAnswers === null)) {
            throw new UseCaseError("PENTATHLON_ANSWERS_MISSING");
          }
          sheet.rankedAt ??= now().toISOString();
        },
      };
    },
  };
}
