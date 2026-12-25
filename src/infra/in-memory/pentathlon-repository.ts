import { UseCaseError } from "@/application/errors";
import type { PentathlonAthlete, PentathlonRepository } from "@/application/pentathlon";
import { DEFAULT_BIB } from "@/domain/bib";
import type { PentathlonQuestion } from "@/domain/pentathlon";
import { isPentathlonAnswer } from "@/domain/pentathlon-answer";
import type { ChampionshipFinal } from "@/domain/pentathlon-result";
import { plain } from "@/domain/start-list-import";

/** The most athletes a search gives, as in the database. */
const ATHLETES_SHOWN = 8;

/**
 * Test double of the PentathlonRepository port, with the rules of the database: nothing before
 * the opening, no answer from the start of the first event, an answer that fits its question, an
 * athlete entered in the competition, each player their own answers; no podium before the lock, the
 * right answers once validated, and a ranking without the blocked players.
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
  /** The pseudo of each player, by id. */
  players?: Record<string, string>;
  now?: () => Date;
}) {
  /** Answers by « player question ». */
  const answers = new Map<string, string>();
  /** What the admin validated, by question: the right answers and the points of each answer. */
  const validated = new Map<string, { right: string[]; points: Record<string, number> }>();
  const finals = new Map<string, ChampionshipFinal[]>();
  const blocked = new Set<string>();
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
    /** The admin validates the right answers of a question. */
    validate(questionId: string, right: string[], points: Record<string, number>) {
      validated.set(questionId, { right, points });
    },
    setFinals(slug: string, results: ChampionshipFinal[]) {
      finals.set(slug, results);
    },
    block: (userId: string) => void blocked.add(userId),
    session(userId: string): PentathlonRepository {
      return {
        async find(slug) {
          const pentathlon = open(slug);
          if (!pentathlon) return null;
          const right = new Set(
            pentathlon.questions.flatMap((q) => validated.get(q.id)?.right ?? []),
          );
          return {
            lockAt: pentathlon.lockAt,
            rankedAt: null,
            athletes: pentathlon.athletes
              .filter((a) => right.has(a.athleteId))
              .map(({ athleteId, name, countryCode }) => ({ athleteId, name, countryCode })),
            finals: new Date(pentathlon.lockAt) <= now() ? (finals.get(slug) ?? []) : [],
            questions: pentathlon.questions.map((q) => {
              const answer = answers.get(`${userId} ${q.id}`) ?? null;
              const athlete = pentathlon.athletes.find(
                (a) => q.answerType === "athlete" && a.athleteId === answer,
              );
              return {
                ...structuredClone(q),
                answer,
                athlete: athlete ? { name: athlete.name, countryCode: athlete.countryCode } : null,
                rightAnswers: validated.get(q.id)?.right ?? null,
                awarded: answer === null ? null : (validated.get(q.id)?.points[answer] ?? null),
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
        async ranking(slug, { offset, limit }) {
          const questions = open(slug)?.questions ?? [];
          if (!questions.some((q) => validated.has(q.id))) return { players: 0, lines: [] };
          const totals = new Map<string, number>();
          for (const [key, answer] of answers) {
            const [player, questionId] = key.split(" ") as [string, string];
            if (blocked.has(player) || !questions.some((q) => q.id === questionId)) continue;
            const points = validated.get(questionId)?.points[answer] ?? 0;
            totals.set(player, (totals.get(player) ?? 0) + points);
          }
          const pseudoOf = (id: string) => fixture.players?.[id] ?? id;
          const sorted = [...totals].sort(
            ([a, p], [b, q]) => q - p || pseudoOf(a).localeCompare(pseudoOf(b), "fr"),
          );
          const lines = sorted.map(([id, points], i) => ({
            line: i + 1,
            rank: sorted.findIndex(([, p]) => p === points) + 1,
            pseudo: pseudoOf(id),
            bib: DEFAULT_BIB,
            points,
            isMe: id === userId,
          }));
          return {
            players: lines.length,
            lines: lines.filter((l) => l.isMe || (l.line > offset && l.line <= offset + limit)),
          };
        },
      };
    },
  };
}
