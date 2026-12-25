"use client";

import { useActionState, useState } from "react";

import { pentathlonPoints as points } from "@/components/pentathlon/points";
import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import {
  PENTATHLON_ANSWER_TYPES,
  PENTATHLON_CHOICE_MAX_LENGTH,
  PENTATHLON_CHOICES_MAX,
  PENTATHLON_CHOICES_MIN,
  PENTATHLON_DEFAULT_POINTS_PER_GAP,
  PENTATHLON_HELP_MAX_LENGTH,
  PENTATHLON_LABEL_MAX_LENGTH,
  PENTATHLON_POINTS_MAX,
  pentathlonTotal,
  type PentathlonDraft,
  type PentathlonQuestion,
} from "@/domain/pentathlon";

import { pentathlonAction, type PentathlonFormState } from "./actions";
import { questionSummary } from "./question-summary";

const text = messages.adminPentathlon;
const field = "min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-base";
const label = "text-sm font-semibold";
function QuestionFields({
  index,
  question,
  onChange,
}: {
  index: number;
  question: PentathlonQuestion;
  onChange: (q: PentathlonQuestion) => void;
}) {
  const id = (name: string) => `${name}-${index}`;
  const choices = question.choices ?? [];
  const setChoices = (next: string[]) => onChange({ ...question, choices: next });
  return (
    <div className="flex flex-col gap-3 px-3.5 pb-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={id("label")} className={label}>
          {text.question}
        </label>
        <input
          id={id("label")}
          name={id("label")}
          maxLength={PENTATHLON_LABEL_MAX_LENGTH}
          value={question.label}
          onChange={(e) => onChange({ ...question, label: e.target.value })}
          className={field}
        />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className={`${label} mb-1`}>{text.answerType}</legend>
        <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
          {PENTATHLON_ANSWER_TYPES.map((type) => (
            <label
              key={type}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border-2 border-border bg-card px-2 text-center text-sm font-bold has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name={id("type")}
                value={type}
                checked={question.answerType === type}
                onChange={() =>
                  onChange({
                    ...question,
                    answerType: type,
                    choices:
                      type === "choice" && choices.length === 0 ? ["", ""] : question.choices,
                    pointsPerGap:
                      type === "number" && question.pointsPerGap === null
                        ? PENTATHLON_DEFAULT_POINTS_PER_GAP
                        : question.pointsPerGap,
                  })
                }
                className="sr-only"
              />
              {text.types[type]}
            </label>
          ))}
        </div>
      </fieldset>
      {question.answerType === "choice" && (
        <fieldset className="flex flex-col gap-2">
          <legend className={`${label} mb-1`}>{text.choices}</legend>
          {choices.map((choice, c) => (
            <div key={c} className="flex gap-2">
              <input
                name={id("choice")}
                aria-label={text.choice(c + 1)}
                maxLength={PENTATHLON_CHOICE_MAX_LENGTH}
                value={choice}
                onChange={(e) => setChoices(choices.map((v, k) => (k === c ? e.target.value : v)))}
                className={field}
              />
              <button
                type="button"
                aria-label={text.removeChoice(c + 1)}
                disabled={choices.length <= PENTATHLON_CHOICES_MIN}
                onClick={() => setChoices(choices.filter((_, k) => k !== c))}
                className="flex min-h-12 min-w-12 items-center justify-center rounded-xl border-2 border-border bg-card text-lg font-bold disabled:opacity-40"
              >
                ×
              </button>
            </div>
          ))}
          {choices.length < PENTATHLON_CHOICES_MAX && (
            <button
              type="button"
              onClick={() => setChoices([...choices, ""])}
              className="min-h-12 rounded-xl border-2 border-border bg-card font-bold"
            >
              {text.addChoice}
            </button>
          )}
        </fieldset>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={id("help")} className={label}>
          {text.help}
        </label>
        <input
          id={id("help")}
          name={id("help")}
          maxLength={PENTATHLON_HELP_MAX_LENGTH}
          value={question.help ?? ""}
          onChange={(e) => onChange({ ...question, help: e.target.value })}
          className={field}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={id("points")} className={label}>
            {text.points}
          </label>
          <input
            id={id("points")}
            name={id("points")}
            type="number"
            inputMode="numeric"
            min={1}
            max={PENTATHLON_POINTS_MAX}
            step={1}
            value={Number.isFinite(question.points) ? question.points : ""}
            onChange={(e) => onChange({ ...question, points: e.target.valueAsNumber })}
            className={`${field} font-mono`}
          />
        </div>
        {question.answerType === "number" && (
          <div className="flex flex-col gap-1">
            <label htmlFor={id("gap")} className={label}>
              {text.pointsPerGap}
            </label>
            <input
              id={id("gap")}
              name={id("gap")}
              type="number"
              inputMode="numeric"
              min={0}
              max={PENTATHLON_POINTS_MAX}
              step={1}
              value={
                question.pointsPerGap !== null && Number.isFinite(question.pointsPerGap)
                  ? question.pointsPerGap
                  : ""
              }
              onChange={(e) => onChange({ ...question, pointsPerGap: e.target.valueAsNumber })}
              className={`${field} font-mono`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The five questions of the pentathlon, folded one by one (boards/1833 overview 7), the opening
 * day and the lock; « Publier le pentathlon » and « Voir comme un joueur » save what is on screen.
 */
export function PentathlonForm({
  slug,
  initial,
  saved,
  lock,
}: {
  slug: string;
  initial: PentathlonDraft;
  /** A draft was saved before (else the proposed questions). */
  saved: boolean;
  /** The start of the first event, or the line saying there is none. */
  lock: string;
}) {
  const [state, action] = useActionState<PentathlonFormState, FormData>(pentathlonAction, {});
  // Controlled fields: React empties a form after its action, a refused draft must stay on screen.
  const [questions, setQuestions] = useState(initial.questions);
  const [opensOn, setOpensOn] = useState(initial.opensOn);
  const update = (i: number) => (q: PentathlonQuestion) =>
    setQuestions(questions.map((old, k) => (k === i ? q : old)));
  return (
    // No browser check: a field of a folded question could not show it; the domain says which.
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <p className="text-base">
        {(saved ? text.introDraft : text.introNew)(points(pentathlonTotal(questions)))}
      </p>
      <ol className="flex flex-col rounded-card border border-border bg-card">
        {questions.map((q, i) => (
          <li key={i} className="border-b border-border last:border-b-0">
            <details open={i === 0} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3.5 py-3">
                <span className="font-display text-2xl font-bold">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold break-words">{q.label || text.question}</span>
                  <span className="text-sm text-muted-foreground">{questionSummary(q)}</span>
                </span>
                <span
                  aria-hidden
                  className="text-xl transition-transform group-open:rotate-90 motion-reduce:transition-none"
                >
                  ›
                </span>
              </summary>
              <QuestionFields index={i} question={q} onChange={update(i)} />
            </details>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5">
        <label htmlFor="opensOn" className={label}>
          {text.opening}
        </label>
        <input
          id="opensOn"
          name="opensOn"
          type="date"
          value={opensOn}
          onChange={(e) => setOpensOn(e.target.value)}
          className={field}
        />
        <p className="text-sm">
          <span className="font-bold">{text.lockTitle}</span> {text.lockHelp}
        </p>
        <p className="text-sm text-muted-foreground">{lock}</p>
      </div>
      {state.error && (
        <p
          role="alert"
          className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
        >
          {state.error}
        </p>
      )}
      {state.saved && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.saved}
        </p>
      )}
      <SubmitButton intent="publish" pendingLabel={text.publishing}>
        {text.publish}
      </SubmitButton>
      <SubmitButton intent="preview" variant="outline" pendingLabel={text.previewing}>
        {text.preview}
      </SubmitButton>
      <SubmitButton intent="save" variant="muted" pendingLabel={text.saving}>
        {text.save}
      </SubmitButton>
    </form>
  );
}
