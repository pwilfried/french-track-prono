import { UseCaseError } from "@/application/errors";
import type { PentathlonAthlete, PentathlonRepository } from "@/application/pentathlon";
import type { PentathlonQuestion } from "@/domain/pentathlon";
import { isPentathlonAnswer } from "@/domain/pentathlon-answer";
import { plain } from "@/domain/start-list-import";

/** The most athletes a search gives, as in the database. */
const ATHLETES_SHOWN = 8;

/**
 * Test double of the PentathlonRepository port, with the rules of the database: nothing before
 * the opening, no answer from the start of the first event, an answer that fits its question, an
 * athlete entered in the competition, each player their own answers.
 */
export function createInMemoryPentathlonStore(fixture: {
  /** The published pentathlons by competition; `athletes`: the entered ones, best known first. */
  competitions: Record<
    string,
    {
      opensAt: string;
      lockAt: string;
      questions: (PentathlonQuestion & { id: string })[];
      athletes: PentathlonAthlete[];
    }
  >;
  now?: () => Date;
}) {
  /** Answers by « player question ». */
  const answers = new Map<string, string>();
  const now = fixture.now ?? (() => new Date());
  const open = (slug: string) => {
    const found = Object.hasOwn(fixture.competitions, slug) ? fixture.competitions[slug] : null;
    return found && new Date(found.opensAt) <= now() ? found : null;
  };
  return {
    /** The timetable changes: the lock follows the first event. */
    moveFirstEvent(slug: string, startsAt: string) {
      fixture.competitions[slug]!.lockAt = startsAt;
    },
    session(userId: string): PentathlonRepository {
      return {
        async find(slug) {
          const pentathlon = open(slug);
          if (!pentathlon) return null;
          return {
            lockAt: pentathlon.lockAt,
            questions: pentathlon.questions.map((q) => {
              const answer = answers.get(`${userId} ${q.id}`) ?? null;
              const athlete = pentathlon.athletes.find(
                (a) => q.answerType === "athlete" && a.athleteId === answer,
              );
              return {
                ...structuredClone(q),
                answer,
                athlete: athlete ? { name: athlete.name, countryCode: athlete.countryCode } : null,
              };
            }),
          };
        },
        async answer(questionId, answer) {
          const pentathlon = Object.keys(fixture.competitions)
            .map(open)
            .find((p) => p?.questions.some((q) => q.id === questionId));
          if (!pentathlon) throw new UseCaseError("PENTATHLON_NOT_OPEN");
          if (new Date(pentathlon.lockAt) <= now()) throw new UseCaseError("PENTATHLON_LOCKED");
          const question = pentathlon.questions.find((q) => q.id === questionId)!;
          const entered =
            question.answerType !== "athlete" ||
            pentathlon.athletes.some((a) => a.athleteId === answer);
          if (!isPentathlonAnswer(question, answer) || !entered) {
            throw new UseCaseError("PENTATHLON_ANSWER_INVALID");
          }
          answers.set(`${userId} ${questionId}`, answer);
        },
        async athletes(slug, query, countryCodes) {
          return (open(slug)?.athletes ?? [])
            .filter(
              (a) => plain(a.name).includes(plain(query)) || countryCodes.includes(a.countryCode),
            )
            .slice(0, ATHLETES_SHOWN);
        },
      };
    },
  };
}
