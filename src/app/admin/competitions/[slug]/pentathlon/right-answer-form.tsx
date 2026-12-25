"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { PentathlonAthlete } from "@/application/pentathlon";
import type { People, QuestionToValidate } from "@/application/pentathlon-answers";
import { SubmitButton } from "@/components/account/submit-button";
import { answerText } from "@/components/pentathlon/answer-text";
import { AthleteAnswer, type SearchAthletes } from "@/components/pentathlon/athlete-answer";
import { NATIONS } from "@/domain/nation";
import {
  PENTATHLON_FAMILIES,
  PENTATHLON_NUMBER_MAX,
  PENTATHLON_YES_NO,
} from "@/domain/pentathlon-answer";
import { isSingleAnswer } from "@/domain/pentathlon-result";

import { validateAnswerAction } from "./actions";

const text = messages.adminPentathlonAnswers;
const FIELD = "min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base";

/** The answers to pick from; null when they are searched or typed. */
function optionsOf(question: QuestionToValidate): readonly string[] | null {
  switch (question.answerType) {
    case "choice":
      return question.choices ?? [];
    case "family":
      return PENTATHLON_FAMILIES;
    case "yes_no":
      return PENTATHLON_YES_NO;
    default:
      return null;
  }
}

/** The right answer of a question, several on a tie (#2340). */
export function RightAnswerForm({
  slug,
  position,
  question,
  initial,
  people: known,
  athletes,
  search,
  cancelHref,
}: {
  slug: string;
  position: number;
  question: QuestionToValidate;
  /** The validated answers, else the proposed ones. */
  initial: string[];
  people: People;
  /** The athletes shown before any search. */
  athletes: PentathlonAthlete[];
  search: SearchAthletes;
  cancelHref: string;
}) {
  const [chosen, setChosen] = useState(initial);
  const [people, setPeople] = useState(known);
  const add = (answer: string) => setChosen((all) => [...new Set([...all, answer])]);
  const remove = (answer: string) => setChosen((all) => all.filter((a) => a !== answer));
  const nameOf = (answer: string) => people[answer]?.name ?? answerText(question, answer);
  const single = isSingleAnswer(question);
  const options = optionsOf(question);
  const picked = question.answerType === "country" || question.answerType === "athlete";
  return (
    <>
      <form action={validateAnswerAction} className="flex flex-col gap-4">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="position" value={position} />
        <input type="hidden" name="question" value={question.id} />
        {!single && <p className="text-sm text-muted-foreground">{text.severalHint}</p>}
        {question.answerType === "number" && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {text.number}
            <input
              name="answer"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={String(PENTATHLON_NUMBER_MAX).length}
              value={chosen[0] ?? ""}
              onChange={(event) => {
                const typed = event.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
                setChosen(typed === "" ? [] : [typed]);
              }}
              className={`${FIELD} font-mono`}
            />
          </label>
        )}
        {options && (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{question.label}</legend>
            {options.map((option) => (
              <label
                key={option}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 border-border bg-card px-3.5 py-2 font-semibold has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input
                  type={single ? "radio" : "checkbox"}
                  name="answer"
                  value={option}
                  checked={chosen.includes(option)}
                  onChange={(event) =>
                    single
                      ? setChosen([option])
                      : event.target.checked
                        ? add(option)
                        : remove(option)
                  }
                  className="size-5 shrink-0 accent-primary"
                />
                <span className="min-w-0 break-words">{answerText(question, option)}</span>
              </label>
            ))}
          </fieldset>
        )}
        {picked && chosen.length > 0 && (
          <ul aria-label={text.chosen} className="flex flex-col gap-2">
            {chosen.map((answer) => (
              <li
                key={answer}
                className="flex items-center gap-3 rounded-xl border-2 border-primary bg-card pl-3.5"
              >
                <input type="hidden" name="answer" value={answer} />
                <span className="min-w-0 flex-1 font-bold break-words">{nameOf(answer)}</span>
                <button
                  type="button"
                  aria-label={text.remove(nameOf(answer))}
                  onClick={() => remove(answer)}
                  className="grid size-12 shrink-0 place-items-center text-lg font-bold"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {question.answerType === "country" && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {text.addCountry}
            <select
              value=""
              onChange={(event) => event.target.value && add(event.target.value)}
              className={FIELD}
            >
              <option value="">{text.choose}</option>
              {NATIONS.filter((n) => !chosen.includes(n.code)).map((n) => (
                <option key={n.code} value={n.code}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <SubmitButton pendingLabel={text.validating} disabled={chosen.length === 0}>
          {text.save}
        </SubmitButton>
        <Link
          href={cancelHref}
          className="flex min-h-12 items-center justify-center rounded-full border-2 border-border font-bold"
        >
          {text.cancel}
        </Link>
      </form>
      {/* Outside the form: « Entrée » in the search must not validate the answer. */}
      {question.answerType === "athlete" && (
        <AthleteAnswer
          first={athletes}
          chosen={null}
          search={search}
          onChoose={({ athleteId, name, countryCode }) => {
            setPeople((all) => ({ ...all, [athleteId]: { name, countryCode } }));
            add(athleteId);
          }}
        />
      )}
    </>
  );
}
