"use client";

import { useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { CountryFlag } from "@/components/athletes/country-flag";
import { Animal } from "@/components/band/animal";
import { nationName, NATIONS } from "@/domain/nation";
import {
  isPentathlonAnswer,
  PENTATHLON_FAMILIES,
  PENTATHLON_FIRST_COUNTRIES,
  PENTATHLON_NUMBER_MAX,
  PENTATHLON_YES_NO,
  steppedNumber,
  type PentathlonFamily,
} from "@/domain/pentathlon-answer";
import type { PentathlonQuestion } from "@/domain/pentathlon";
import { cn } from "@/lib/utils";

import { ANSWER_TILE } from "./answer-tile";

const text = messages.pentathlon;

/** An answer as the player reads it; an athlete's name comes from the caller. */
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

/** A picture and its name on a tile; one above the other on a narrow phone, so no word is cut. */
const PICTURED =
  "flex min-w-0 flex-1 items-center gap-2.5 text-left max-[374px]:flex-col max-[374px]:gap-1 max-[374px]:text-center";

type AnswerProps = { answer: string | null; onAnswer: (answer: string) => void };

const STEP_BUTTON =
  "size-16 shrink-0 rounded-2xl border-2 border-game-edge-strong bg-game-card text-3xl leading-none text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none disabled:opacity-60";

/** « − 6 + »: the number can also be typed. */
function NumberAnswer({ answer, onAnswer }: AnswerProps) {
  /** The field emptied while typing: nothing to save yet. */
  const [emptied, setEmptied] = useState(false);
  const number = Number(answer ?? 0);
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-game-card px-4 py-6 ring-1 ring-game-edge">
      <button
        type="button"
        aria-label={text.less}
        disabled={number === 0}
        onClick={() => onAnswer(steppedNumber(answer, -1))}
        className={STEP_BUTTON}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        aria-label={text.number}
        value={emptied ? "" : number}
        onChange={(event) => {
          const typed = event.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
          setEmptied(typed === "");
          if (isPentathlonAnswer({ answerType: "number", choices: null }, typed)) onAnswer(typed);
        }}
        onBlur={() => setEmptied(false)}
        className="w-full min-w-0 rounded-xl bg-transparent text-center font-game text-8xl leading-none font-black text-game-gold-text tabular-nums focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
      />
      <button
        type="button"
        aria-label={text.more}
        disabled={number === PENTATHLON_NUMBER_MAX}
        onClick={() => onAnswer(steppedNumber(answer, 1))}
        className={STEP_BUTTON}
      >
        +
      </button>
    </div>
  );
}

/** Two columns of tiles, one per possible answer. */
function Tiles({
  options,
  answer,
  onAnswer,
  children,
}: AnswerProps & { options: { value: string; label: ReactNode }[]; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {options.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={answer === value}
          onClick={() => onAnswer(value)}
          className={ANSWER_TILE}
        >
          {label}
        </button>
      ))}
      {children}
    </div>
  );
}

/** The countries most often in front, then every other one in a list. */
function CountryAnswer({ answer, onAnswer }: AnswerProps) {
  const other = answer !== null && !PENTATHLON_FIRST_COUNTRIES.includes(answer);
  return (
    <Tiles
      answer={answer}
      onAnswer={onAnswer}
      options={PENTATHLON_FIRST_COUNTRIES.map((code) => ({
        value: code,
        label: (
          <span className={PICTURED}>
            <CountryFlag code={code} />
            <span className="min-w-0 break-words">{nationName(code)}</span>
          </span>
        ),
      }))}
    >
      <select
        aria-label={text.otherCountry}
        value={other ? answer : ""}
        onChange={(event) => event.target.value && onAnswer(event.target.value)}
        className={cn(ANSWER_TILE, "w-full text-base", other && "border-game-pick bg-game-picked")}
      >
        <option value="">{text.otherCountry}</option>
        {NATIONS.filter((n) => !PENTATHLON_FIRST_COUNTRIES.includes(n.code)).map((n) => (
          <option key={n.code} value={n.code}>
            {n.name}
          </option>
        ))}
      </select>
    </Tiles>
  );
}

/** How a question is answered, by its type; an athlete has its own search (`AthleteAnswer`). */
export function QuestionAnswer({
  question,
  ...props
}: AnswerProps & { question: Pick<PentathlonQuestion, "answerType" | "choices"> }) {
  switch (question.answerType) {
    case "number":
      return <NumberAnswer {...props} />;
    case "country":
      return <CountryAnswer {...props} />;
    case "family":
      return (
        <Tiles
          {...props}
          options={PENTATHLON_FAMILIES.map((family) => ({
            value: family,
            label:
              family === "none" ? (
                text.noFamily
              ) : (
                <span className={PICTURED}>
                  <Animal kind={family} />
                  <span className="min-w-0 break-words">{messages.band.families[family]}</span>
                </span>
              ),
          }))}
        />
      );
    case "yes_no":
      return (
        <Tiles
          {...props}
          options={PENTATHLON_YES_NO.map((v) => ({ value: v, label: text.yesNo[v] }))}
        />
      );
    default:
      return (
        <Tiles
          {...props}
          options={(question.choices ?? []).map((c) => ({
            value: c,
            label: <span className="min-w-0 break-words">{c}</span>,
          }))}
        />
      );
  }
}
