import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getCompetitionFile } from "@/application/list-competitions";
import { getPentathlonForAdmin } from "@/application/pentathlon-admin";
import { getPentathlonAnswers } from "@/application/pentathlon-answers";
import { ErrorNotice } from "@/components/error-notice";
import { pentathlonPoints as points } from "@/components/pentathlon/points";
import { TIME_ZONE } from "@/domain/competition";
import { defaultPentathlon, pentathlonTotal, type PentathlonQuestion } from "@/domain/pentathlon";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabasePentathlonAdminRepository,
  createSupabasePentathlonAnswersRepository,
} from "@/infra";

import { messages } from "../../../../messages.fr";
import { adminOnly } from "../../../guard";
import { AdminShell } from "../../admin-shell";
import { PentathlonForm } from "./pentathlon-form";
import { questionSummary } from "./question-summary";
import { RightAnswers, type RightAnswersSearch } from "./right-answers";

const text = messages.adminPentathlon;
const day = (isoDay: string) =>
  new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  });
const instant = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });

/** A question as the players will read it (« Voir comme un joueur », and once published). */
function PlayerQuestion({ index, question }: { index: number; question: PentathlonQuestion }) {
  const options =
    question.answerType === "choice"
      ? (question.choices ?? [])
      : question.answerType === "yes_no"
        ? text.previewYesNo
        : [];
  return (
    <li className="flex flex-col gap-2 border-b border-border px-3.5 py-3 last:border-b-0">
      <p className="flex gap-3">
        <span className="font-display text-2xl font-bold">{index + 1}</span>
        <span className="flex min-w-0 flex-col">
          <span className="font-bold break-words">{question.label}</span>
          {question.help && <span className="text-sm text-muted-foreground">{question.help}</span>}
        </span>
      </p>
      {options.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {options.map((option) => (
            <li
              key={option}
              className="rounded-xl border-2 border-border px-3 py-1.5 text-sm font-semibold"
            >
              {option}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        {question.answerType === "choice" || question.answerType === "yes_no"
          ? text.previewPoints(points(question.points))
          : text.previewLine(questionSummary(question), points(question.points))}
      </p>
    </li>
  );
}

/**
 * The championship pentathlon of a competition: its questions (#2339, boards/1833 overview 7), then
 * the right answers from the start of the first event (#2340, overview 8).
 */
export default async function AdminPentathlonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ apercu?: string; publie?: string } & RightAnswersSearch>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const search = await searchParams;
  const page = `/admin/competitions/${slug}/pentathlon`;
  let loaded;
  try {
    const file = await getCompetitionFile({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ slug });
    const { state, pentathlon } = await getPentathlonForAdmin({
      pentathlons: createSupabasePentathlonAdminRepository(client),
    }).execute({
      competitionSlug: slug,
      proposed: defaultPentathlon(file.startsOn, text.defaults),
    });
    const answers =
      state === "published"
        ? await getPentathlonAnswers({
            answers: createSupabasePentathlonAnswersRepository(client),
          }).execute({ competitionSlug: slug, now: new Date() })
        : null;
    loaded = { file, state, pentathlon, answers };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "COMPETITION_NOT_FOUND") notFound();
      loaded = null;
    } else {
      throw error;
    }
  }
  const back = { href: `/admin/competitions/${slug}`, label: loaded?.file.name ?? text.title };
  if (!loaded) {
    return (
      <AdminShell title={text.title} back={back}>
        <ErrorNotice retryHref={page} message={messages.errors.PENTATHLON_UNAVAILABLE} />
      </AdminShell>
    );
  }
  const { file, state, pentathlon, answers } = loaded;
  if (answers?.locked) {
    return (
      <RightAnswers
        client={client}
        slug={slug}
        competition={file.name}
        answers={answers}
        search={search}
        back={back}
      />
    );
  }
  const total = points(pentathlonTotal(pentathlon.questions));
  const dates = (
    <p className="text-muted-foreground">
      {text.dates(file.name, day(file.startsOn), day(file.endsOn))}
    </p>
  );
  // The lock: the start of the first event (eventList is in time order), saved or not.
  const lockAt = pentathlon.lockAt ?? file.eventList[0]?.startsAt ?? null;
  const preview = search.apercu !== undefined && state === "draft";

  if (state === "published" || preview) {
    return (
      <AdminShell title={preview ? text.previewTitle : text.title} back={back}>
        {dates}
        {search.publie !== undefined && (
          <p
            role="status"
            className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
          >
            {text.published}
          </p>
        )}
        <p>
          {preview
            ? text.previewIntro
            : text.introPublished(total, instant(pentathlon.publishedAt ?? ""))}
        </p>
        <ol className="flex flex-col rounded-card border border-border bg-card">
          {pentathlon.questions.map((q, i) => (
            <PlayerQuestion key={i} index={i} question={q} />
          ))}
        </ol>
        {preview && (
          <Link
            href={page}
            className="flex min-h-12 items-center justify-center rounded-full border-2 border-border font-bold"
          >
            {text.previewBack}
          </Link>
        )}
      </AdminShell>
    );
  }

  return (
    <AdminShell title={text.title} back={back}>
      {dates}
      <PentathlonForm
        slug={slug}
        initial={pentathlon}
        saved={state === "draft"}
        lock={lockAt ? text.lockAt(instant(lockAt)) : text.noEvent}
      />
    </AdminShell>
  );
}
