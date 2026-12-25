"use client";

import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { AnsweredQuestion, PentathlonAthlete } from "@/application/pentathlon";
import { Animal } from "@/components/band/animal";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { firstUnanswered, missingAnswers } from "@/domain/pentathlon-answer";
import { cn } from "@/lib/utils";

import { answerText } from "./answer-text";
import { AthleteAnswer, type SearchAthletes } from "./athlete-answer";
import { pentathlonPoints as points } from "./points";
import { QuestionAnswer } from "./question-answer";
import { QUESTION_LIST, QuestionLine } from "./question-line";
import { ShareLink } from "@/components/championship/share-link";
import { useSavedAnswers, type SaveAnswer } from "./use-saved-answers";

const text = messages.pentathlon;
const HEADING = "font-game text-[34px] leading-none font-black break-words uppercase outline-none";

/** The five lanes: the current question in gold, the ones without an answer dimmed. */
function Lanes({
  answers,
  current,
  onGo,
}: {
  answers: (string | null)[];
  current: number;
  onGo: (index: number) => void;
}) {
  return (
    <ol
      aria-label={text.steps}
      className="grid auto-cols-fr grid-flow-col divide-x-2 divide-white/55 overflow-hidden rounded-xl bg-game-tartan"
    >
      {answers.map((answer, i) => (
        <li key={i}>
          <button
            type="button"
            aria-label={text.step(i + 1, answer !== null)}
            aria-current={i === current ? "step" : undefined}
            onClick={() => onGo(i)}
            className={cn(
              "h-[46px] w-full font-game text-2xl leading-none font-black focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none focus-visible:ring-inset",
              i === current
                ? "bg-game-gold text-game-night"
                : answer === null
                  ? "text-white/70"
                  : "text-white",
            )}
          >
            {i + 1}
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * The championship pentathlon of a player (#1833, boards/1833 overviews 2 to 4): one question at a
 * time, each answer saved as it is given, then the five together. After the lock, see `PentathlonFollow`.
 */
export function PentathlonPlay({
  questions,
  athletes,
  when,
  path,
  competition,
  save,
  search,
}: {
  questions: AnsweredQuestion[];
  /** The athletes proposed before any search. */
  athletes: PentathlonAthlete[];
  /** When it locks: « vendredi 10 septembre à 20:30 ». */
  when: string;
  /** This page, to share. */
  path: string;
  competition: string;
  save: SaveAnswer;
  search: SearchAthletes;
}) {
  const { answers, saving, error, give } = useSavedAnswers({
    questions,
    save,
    failed: messages.errors.PENTATHLON_ANSWER_UNSAVED,
  });
  /** The question on screen, or null for the five answers together. */
  const [current, setCurrent] = useState<number | null>(() =>
    firstUnanswered(questions.map((q) => q.answer)),
  );
  /** Who the athletes chosen are, by id: an answer only holds the id. */
  const [people, setPeople] = useState<Record<string, { name: string; countryCode: string }>>(() =>
    Object.fromEntries(
      questions.flatMap((q) => (q.answer && q.athlete ? [[q.answer, q.athlete]] : [])),
    ),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    // The next question is read out, and seen from its top.
    if (moved.current) heading.current?.focus();
  }, [current]);
  const go = (index: number | null) => {
    moved.current = true;
    setCurrent(index);
  };

  const alert = error && (
    <p role="alert" className="font-semibold text-game-alert-text">
      {error}
    </p>
  );

  if (current === null) {
    const missing = missingAnswers(answers);
    const [title, hint] =
      missing > 0
        ? [text.missingTitle(missing), text.missingHint(when)]
        : [text.savedTitle, text.changeUntil(when)];
    return (
      <>
        <div className="flex items-center gap-3.5">
          <Animal kind="renard" size="medium" />
          <div className="min-w-0">
            <h2 ref={heading} tabIndex={-1} className={HEADING}>
              {saving ? text.saving : title}
            </h2>
            <p className="mt-1 text-sm text-game-ink-soft">{hint}</p>
          </div>
        </div>
        {alert}
        <ol className={QUESTION_LIST}>
          {questions.map((question, i) => {
            const answer = answers[i] ?? null;
            return (
              <QuestionLine
                key={question.id}
                n={i + 1}
                label={question.label}
                answer={
                  answer === null
                    ? text.noAnswer
                    : (people[answer]?.name ?? answerText(question, answer))
                }
              >
                <button
                  type="button"
                  aria-label={answer === null ? text.answerLabel(i + 1) : text.changeLabel(i + 1)}
                  onClick={() => go(i)}
                  className="min-h-11 shrink-0 px-1 text-sm font-bold underline underline-offset-4 focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
                >
                  {answer === null ? text.answer : text.change}
                </button>
              </QuestionLine>
            );
          })}
        </ol>
        <ShareLink
          title={text.title}
          path={path}
          line={text.shareText(competition)}
          label={text.share}
        />
      </>
    );
  }

  const question = questions[current]!;
  const answer = answers[current] ?? null;
  const last = current === questions.length - 1;
  const isNumber = question.answerType === "number";
  const next = () => {
    // The zero on screen is an answer once the player goes on with it.
    if (isNumber && answer === null) give(current, "0");
    go(last ? null : current + 1);
  };
  return (
    <>
      <Lanes answers={answers} current={current} onGo={go} />
      <div className="flex flex-col gap-1.5">
        <h2 ref={heading} tabIndex={-1} className={HEADING}>
          {question.label}
        </h2>
        <p className="text-sm break-words text-game-ink-soft">
          {question.pointsPerGap
            ? text.worthNumber(points(question.points), points(question.pointsPerGap))
            : text.worth(points(question.points))}
          {question.help && ` ${question.help}`}
        </p>
      </div>
      <div role="group" aria-label={question.label}>
        {question.answerType === "athlete" ? (
          <AthleteAnswer
            key={question.id}
            first={athletes}
            chosen={answer && people[answer] ? { athleteId: answer, ...people[answer] } : null}
            search={search}
            onChoose={({ athleteId, name, countryCode }) => {
              setPeople((all) => ({ ...all, [athleteId]: { name, countryCode } }));
              give(current, athleteId);
            }}
          />
        ) : (
          <QuestionAnswer
            key={question.id}
            question={question}
            answer={answer}
            onAnswer={(value) => give(current, value)}
          />
        )}
      </div>
      {alert}
      <p role="status" className="min-h-5 text-sm text-game-ink-soft">
        {saving ? text.saving : answer !== null && !error ? text.saved : ""}
      </p>
      <div className="flex gap-2.5">
        {current > 0 && (
          <button
            type="button"
            onClick={() => go(current - 1)}
            className={cn(GAME_OUTLINE_BUTTON, "w-auto")}
          >
            {text.before}
          </button>
        )}
        <button
          type="button"
          onClick={next}
          className={cn(GAME_ACTION_BUTTON, "w-auto flex-1 font-game uppercase")}
        >
          {last ? text.finish : answer === null && !isNumber ? text.skip : text.next}
        </button>
      </div>
    </>
  );
}
