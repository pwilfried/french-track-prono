import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import type { ComponentProps } from "react";

import type { ErrorCode } from "@/application/errors";
import { searchPentathlonAthletes } from "@/application/pentathlon";
import type { getPentathlonAnswers, People } from "@/application/pentathlon-answers";
import { SubmitButton } from "@/components/account/submit-button";
import { answerText } from "@/components/pentathlon/answer-text";
import { TIME_ZONE } from "@/domain/competition";
import { createSupabasePentathlonRepository } from "@/infra";

import { searchPentathlonAthletesAction } from "../../../../competitions/[slug]/pentathlon/actions";
import { messages } from "../../../../messages.fr";
import { AdminShell } from "../../admin-shell";
import { rankPentathlonAction, validateAnswerAction } from "./actions";
import { RightAnswerForm } from "./right-answer-form";

const text = messages.adminPentathlonAnswers;

type Answers = NonNullable<Awaited<ReturnType<ReturnType<typeof getPentathlonAnswers>["execute"]>>>;
type Question = Answers["questions"][number];

export type RightAnswersSearch = {
  /** The question whose answer is being typed, 1 to 5. */
  question?: string;
  valide?: string;
  classement?: string;
  erreur?: string;
};

const SHOWN_NAMES = 3;

/** « États-Unis », or « 2 athlètes à égalité » and who they are. */
function readAnswers(question: Question, answers: string[], people: People) {
  const names = answers.map((answer) => people[answer]?.name ?? answerText(question, answer));
  if (names.length === 1) return { title: names[0]!, names: null };
  const count = question.answerType === "athlete" ? text.tied.athlete : text.tied.other;
  const more = names.length - SHOWN_NAMES;
  return {
    title: count(names.length),
    names:
      names.slice(0, SHOWN_NAMES).join(", ") + (more > 0 ? ` ${messages.adminLog.more(more)}` : ""),
  };
}

const sameAnswers = (a: string[], b: string[]) =>
  a.length === b.length && a.every((answer) => b.includes(answer));

/** One question: its right answers, the ones proposed to validate, or nothing yet. */
function AnswerRow({
  slug,
  index,
  question,
  people,
}: {
  slug: string;
  index: number;
  question: Question;
  people: People;
}) {
  const n = index + 1;
  const { rightAnswers } = question;
  const proposed =
    question.proposed && "answers" in question.proposed ? question.proposed.answers : null;
  const waiting =
    question.proposed && "waiting" in question.proposed ? question.proposed.waiting : null;
  const shown = rightAnswers ?? proposed;
  const read = shown && readAnswers(question, shown, people);
  const edit = `/admin/competitions/${slug}/pentathlon?question=${n}`;
  const soft = "block text-sm break-words text-muted-foreground";
  return (
    <li className="flex items-center gap-3 border-b border-border px-3.5 py-3 last:border-b-0">
      <span
        aria-hidden="true"
        className="grid size-[34px] shrink-0 place-items-center rounded-lg bg-game-tartan font-game text-xl font-black text-white"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <span className={soft}>{question.label}</span>
        <b className="block break-words">{read ? read.title : text.toType}</b>
        {read?.names && <span className="block text-sm break-words">{read.names}</span>}
        {read?.names && <span className={soft}>{text.allRight}</span>}
        {rightAnswers ? (
          <span className="block text-sm font-semibold text-success-text">✓ {text.validated}</span>
        ) : proposed ? (
          <span className={soft}>{text.proposed[question.answerType]}</span>
        ) : (
          waiting !== null && <span className={soft}>{text.waiting(waiting)}</span>
        )}
        {rightAnswers && proposed && !sameAnswers(rightAnswers, proposed) && (
          <span className="block text-sm font-semibold break-words text-accent-text">
            {text.differs(
              proposed.map((a) => people[a]?.name ?? answerText(question, a)).join(", "),
            )}
          </span>
        )}
        {!rightAnswers && proposed && (
          <Link
            href={edit}
            aria-label={text.otherLabel(n)}
            className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
          >
            {text.other}
          </Link>
        )}
      </div>
      {!rightAnswers && proposed ? (
        <form action={validateAnswerAction} className="shrink-0">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="question" value={question.id} />
          {proposed.map((answer) => (
            <input key={answer} type="hidden" name="answer" value={answer} />
          ))}
          <SubmitButton
            variant="outline"
            className="px-3.5"
            pendingLabel={text.validating}
            ariaLabel={text.validateLabel(n)}
          >
            {text.validate}
          </SubmitButton>
        </form>
      ) : (
        <Link
          href={edit}
          aria-label={rightAnswers ? text.correctLabel(n) : text.typeLabel(n)}
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold underline underline-offset-4"
        >
          {rightAnswers ? text.correct : text.type}
        </Link>
      )}
    </li>
  );
}

/** « Les réponses » (#2340, boards/1833 overview 8), or the form of one of them. */
export async function RightAnswers({
  client,
  slug,
  competition,
  answers,
  search,
  back,
}: {
  client: SupabaseClient;
  slug: string;
  competition: string;
  answers: Answers;
  search: RightAnswersSearch;
  back: ComponentProps<typeof AdminShell>["back"];
}) {
  const { questions, people, toValidate, rankedAt } = answers;
  const page = `/admin/competitions/${slug}/pentathlon`;
  const error =
    search.erreur && Object.hasOwn(messages.errors, search.erreur)
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  const done = search.valide ? text.saved : search.classement ? text.ranked : null;
  const notice = error ? (
    <p
      role="alert"
      className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
    >
      {error}
    </p>
  ) : (
    done && (
      <p
        role="status"
        className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
      >
        {done}
      </p>
    )
  );

  const position = Number(search.question);
  const question = Number.isInteger(position) ? questions[position - 1] : undefined;
  if (question) {
    const proposed =
      question.proposed && "answers" in question.proposed ? question.proposed.answers : [];
    const athletes =
      question.answerType === "athlete"
        ? await searchPentathlonAthletes({
            pentathlons: createSupabasePentathlonRepository(client),
          }).execute({ competitionSlug: slug, query: "" })
        : [];
    return (
      <AdminShell title={text.question(position)} back={{ href: page, label: text.title }}>
        <p className="text-lg font-bold break-words">{question.label}</p>
        {question.help && <p className="text-muted-foreground">{question.help}</p>}
        {notice}
        <RightAnswerForm
          slug={slug}
          position={position}
          question={question}
          initial={question.rightAnswers ?? proposed}
          people={people}
          athletes={athletes}
          search={searchPentathlonAthletesAction.bind(null, slug)}
          cancelHref={page}
        />
      </AdminShell>
    );
  }

  return (
    <AdminShell title={text.title} back={back}>
      <p className="text-muted-foreground">
        {competition}. {text.players(answers.players)}
      </p>
      {notice}
      <ol
        aria-label={text.list}
        className="flex flex-col rounded-card border border-border bg-card"
      >
        {questions.map((q, i) => (
          <AnswerRow key={q.id} slug={slug} index={i} question={q} people={people} />
        ))}
      </ol>
      <form action={rankPentathlonAction}>
        <input type="hidden" name="slug" value={slug} />
        <SubmitButton
          pendingLabel={text.ranking}
          disabled={toValidate > 0}
          variant={rankedAt ? "outline" : "default"}
        >
          {rankedAt ? text.rankAgain : text.rank}
        </SubmitButton>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        {rankedAt &&
          `${text.rankedOn(
            new Date(rankedAt).toLocaleString("fr-FR", {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: TIME_ZONE,
            }),
          )} `}
        {toValidate > 0 ? text.left(toValidate) : text.correctable}
      </p>
    </AdminShell>
  );
}
