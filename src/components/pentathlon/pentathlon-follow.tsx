import { messages } from "@/app/messages.fr";
import type { ChampionshipRanking } from "@/application/championship-ranking";
import type { FollowedQuestion } from "@/application/pentathlon";
import type { People } from "@/application/pentathlon-answers";
import { RankingSection } from "@/components/championship/ranking-section";
import { placeOf, ScoreBand } from "@/components/championship/score-band";
import { ShareLink } from "@/components/championship/share-link";
import { pentathlonTotal } from "@/domain/pentathlon";
import { cn } from "@/lib/utils";

import { answerText } from "./answer-text";
import { pentathlonPoints as points } from "./points";
import { QUESTION_LIST, QuestionLine } from "./question-line";

const text = messages.pentathlon.follow;

/** Where a question stands: won or lost once validated, else what the results say so far. */
function stateOf(question: FollowedQuestion, nameOf: (answer: string) => string): string {
  const { answer, rightAnswers, lead } = question;
  if (rightAnswers) {
    return answer !== null && rightAnswers.includes(answer)
      ? text.right
      : text.result(rightAnswers.map(nameOf).join(", "));
  }
  if (!lead || lead.length === 0) return text.running;
  if (question.answerType === "country" || question.answerType === "athlete") {
    if (answer !== null && lead.includes(answer)) return text.leading(lead.length > 1);
    return lead.length > 1 ? text.tiedAhead(lead.length) : text.ahead(nameOf(lead[0]!));
  }
  return text.soFar(lead.map(nameOf).join(", "));
}

/**
 * The championship pentathlon after its lock (#2341, boards/1833 overviews 5 and 6): the points won
 * so far and where each question stands, then the final result; the first players and the player's
 * own place. A player without any answer only sees the ranking.
 */
export function PentathlonFollow({
  questions,
  people,
  final,
  ranking,
  path,
  competition,
}: {
  questions: FollowedQuestion[];
  /** Who the athletes named by the results are, by id. */
  people: People;
  /** The final ranking is computed. */
  final: boolean;
  /** The first players and the reader; null when it cannot be read. */
  ranking: ChampionshipRanking | null;
  /** The page of this pentathlon. */
  path: string;
  competition: string;
}) {
  const played = questions.some((q) => q.answer !== null);
  const won = questions.reduce((sum, q) => sum + (q.awarded ?? 0), 0);
  const left = questions.filter((q) => q.answer !== null && !q.rightAnswers).length;
  const me = ranking?.lines.find((l) => l.isMe);
  const ranked = ranking !== null && ranking.players > 0;
  const total = points(pentathlonTotal(questions));
  return (
    <>
      {!played ? (
        <div className="rounded-2xl bg-game-card p-4 ring-1 ring-game-edge">
          <p className="font-bold">{text.notPlayed}</p>
          <p className="text-sm text-game-ink-soft">
            {ranked ? text.notPlayedRanking : text.notPlayedYet}
          </p>
        </div>
      ) : final ? (
        <ScoreBand
          me={me}
          score={text.score(points(won), total)}
          place={placeOf(me, ranking?.players ?? 0)}
        />
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-game-card p-3.5 ring-1 ring-game-edge">
          <p className="min-w-0">
            <span className="block text-sm text-game-ink-soft">{text.won}</span>
            <span className="block font-game text-[40px] leading-none font-black text-game-gold-text">
              {points(won)} {messages.format.ptsUnit(won)}
            </span>
          </p>
          <p className="max-w-[45%] text-right text-sm text-balance text-game-ink-soft">
            {text.left(left)}
          </p>
        </div>
      )}
      {played && (
        <ol aria-label={text.questions} className={QUESTION_LIST}>
          {questions.map((q, i) => {
            const nameOf = (answer: string) => people[answer]?.name ?? answerText(q, answer);
            const mine = q.answer === null ? null : (q.athlete?.name ?? nameOf(q.answer));
            const wrong = mine !== null && q.rightAnswers && !q.rightAnswers.includes(q.answer!);
            return (
              <QuestionLine
                key={q.id}
                n={i + 1}
                label={q.label}
                answer={
                  mine === null ? messages.pentathlon.noAnswer : wrong ? text.said(mine) : mine
                }
                state={stateOf(q, nameOf)}
              >
                {q.rightAnswers && (
                  <span
                    className={cn(
                      "shrink-0 font-game text-2xl leading-none font-black tabular-nums",
                      q.awarded ? "text-game-win-text" : "text-game-ink-soft",
                    )}
                  >
                    {points(q.awarded ?? 0)}
                    <span className="sr-only"> {messages.format.ptsUnit(q.awarded ?? 0)}</span>
                  </span>
                )}
              </QuestionLine>
            );
          })}
        </ol>
      )}
      <RankingSection
        ranking={ranking}
        final={final}
        label={messages.pentathlon.ranking.label}
        href={`${path}/classement`}
      />
      {final && played && (
        <ShareLink
          title={messages.pentathlon.title}
          path={path}
          line={text.shareText(competition, points(won), total)}
          label={text.share}
        />
      )}
    </>
  );
}
