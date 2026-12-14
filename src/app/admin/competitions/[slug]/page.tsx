import Link from "next/link";
import { notFound } from "next/navigation";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { getCompetitionFile } from "@/application/list-competitions";
import { listManagerScoreRuns } from "@/application/manager-score-runs";
import { searchAthletesPage } from "@/application/list-athletes";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { VenueChip } from "@/components/events/venue-chip";
import { finalsWithoutChallenge } from "@/domain/admin-backlog";
import { TIME_ZONE } from "@/domain/competition";
import { flagOf } from "@/domain/flag";
import { ROUNDS } from "@/domain/rounds";
import { seasonOf } from "@/domain/season";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseCompetitionAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseFrenchTrackRepository,
  createSupabaseManagerScoreRunRepository,
} from "@/infra";

import { loadSeasonCutover } from "../../../competition";
import { messages } from "../../../messages.fr";
import { adminOnly } from "../../guard";
import {
  addEventAction,
  applySuggestedOddsAction,
  computeManagerScoresAction,
  publishCompetitionAction,
  recomputeCompetitionAction,
  setAthleteAction,
} from "../actions";
import { ActionNotice, AdminShell } from "../admin-shell";
import { TimetableForm } from "./timetable-form";

/** Athletes proposed when the admin searches one to add. */
const MATCHES_SHOWN = 8;

const field = "min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base";
const tab = (on: boolean) =>
  on
    ? "flex min-h-10 items-center justify-center rounded-full bg-brand font-bold text-brand-foreground"
    : "flex min-h-10 items-center justify-center rounded-full font-semibold text-muted-foreground";

async function load(
  slug: string,
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
  q: string,
) {
  try {
    const [file, disciplines] = await Promise.all([
      getCompetitionFile({
        competitions: createSupabaseCompetitionAdminRepository(client),
      }).execute({ slug }),
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
    ]);
    // The athletes already in the competition are hidden from the results: ask for that many more.
    const { items: athletes } = q
      ? await searchAthletesPage({
          athletes: createSupabaseAthleteAdminRepository(client),
        }).execute({ query: q, limit: MATCHES_SHOWN + file.athletes.length })
      : { items: [] };
    // « Battez FrenchTrack » challenges are read by season (#1208).
    const frenchTrack = createSupabaseFrenchTrackRepository(client);
    const cutover = await loadSeasonCutover();
    const years = [...new Set([file.startsOn, file.endsOn].map((d) => seasonOf(d, cutover)))];
    const challenged = new Set(
      (await Promise.all(years.map((year) => frenchTrack.challenges(year))))
        .flat()
        .map((c) => c.slug),
    );
    // The last Manager computation (#1307): the file still opens when it cannot be read.
    const managerRun = await listManagerScoreRuns({
      runs: createSupabaseManagerScoreRunRepository(client),
    })
      .execute()
      .then(
        (runs) => runs.find((r) => r.competitionSlug === slug) ?? null,
        (error: unknown) => {
          if (error instanceof UseCaseError) return "unknown" as const;
          throw error;
        },
      );
    return { file, disciplines, athletes, challenged, managerRun };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "COMPETITION_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

export default async function AdminCompetitionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    onglet?: string;
    q?: string;
    enregistre?: string;
    erreur?: string;
    manager?: string;
    recalcul?: string;
    cotes?: string;
    "sans-marque"?: string;
    defi?: string;
    publiee?: string;
  }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const search = await searchParams;
  const athletesTab = search.onglet === "engages";
  const withoutChallenge = search.defi === "sans";
  const q = (search.q ?? "").slice(0, 60);
  const error =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  const loaded = await load(slug, client, q);
  const time =
    loaded === "error"
      ? null
      : new Intl.DateTimeFormat("fr-FR", {
          weekday: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: TIME_ZONE,
        });

  if (loaded === "error") {
    return (
      <AdminShell
        title={messages.adminCompetitions.title}
        back={{ href: "/admin/competitions", label: messages.adminCompetitions.title }}
      >
        <ErrorNotice
          retryHref={`/admin/competitions/${slug}`}
          message={messages.errors.COMPETITIONS_UNAVAILABLE}
        />
      </AdminShell>
    );
  }
  const { file, challenged } = loaded;
  const shownEvents = withoutChallenge
    ? finalsWithoutChallenge(
        file.eventList.map((e) => ({ ...e, id: e.slug })),
        challenged,
      )
    : file.eventList;
  const enteredIds = new Set(file.athletes.map((a) => a.athleteId));
  const matches = loaded.athletes
    .filter((a) => !enteredIds.has(a.athleteId))
    .slice(0, MATCHES_SHOWN);

  return (
    <AdminShell
      title={file.name}
      back={{ href: "/admin/competitions", label: messages.adminCompetitions.title }}
    >
      <p className="-mt-2 text-sm text-muted-foreground">
        <VenueChip venue={file.venue} className="mr-1.5" />
        {messages.adminCompetitions.scope[file.scope]} ·{" "}
        {[file.city, messages.competition.dates(file.startsOn, file.endsOn)]
          .filter(Boolean)
          .join(" · ")}{" "}
        ·{" "}
        <Link href={`/admin/competitions/${slug}/modifier`} className="font-semibold underline">
          {messages.adminCompetitions.edit}
        </Link>
      </p>
      <ActionNotice saved={!!search.enregistre} error={error} />
      {file.draft && (
        <form
          action={publishCompetitionAction}
          className="flex flex-col gap-3 rounded-2xl bg-gold-soft p-3.5 text-gold-ink"
        >
          <input type="hidden" name="slug" value={slug} />
          <p className="text-sm">
            <span className="font-bold">{messages.adminCompetitions.draft.banner}</span>{" "}
            {messages.adminCompetitions.draft.hint}
          </p>
          <SubmitButton pendingLabel={messages.adminCompetitions.draft.publishing}>
            {messages.adminCompetitions.draft.publish}
          </SubmitButton>
        </form>
      )}
      {search.publiee !== undefined && !error && !file.draft && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminCompetitions.draft.published}
        </p>
      )}
      {search.manager !== undefined && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminCompetitions.managerComputed(Number(search.manager) || 0)}
        </p>
      )}
      {search.recalcul !== undefined && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminCompetitions.recomputed(Number(search.recalcul) || 0)}
        </p>
      )}
      {search.cotes !== undefined && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminCompetitions.oddsApplied(
            Number(search.cotes) || 0,
            Number(search["sans-marque"]) || 0,
          )}
        </p>
      )}
      <nav
        aria-label={messages.adminCompetitions.tabs}
        className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
      >
        <Link
          href={`/admin/competitions/${slug}`}
          aria-current={!athletesTab ? "page" : undefined}
          className={tab(!athletesTab)}
        >
          {messages.adminCompetitions.eventsTab(file.eventList.length)}
        </Link>
        <Link
          href={`/admin/competitions/${slug}?onglet=engages`}
          aria-current={athletesTab ? "page" : undefined}
          className={tab(athletesTab)}
        >
          {messages.adminCompetitions.athletesTab(file.athletes.length)}
        </Link>
      </nav>

      {!athletesTab ? (
        <>
          {file.eventList.length > 0 && (
            <nav aria-label={messages.admin.filters} className="flex flex-wrap gap-2">
              {[
                {
                  on: !withoutChallenge,
                  href: `/admin/competitions/${slug}`,
                  label: messages.adminCompetitions.allEvents,
                },
                {
                  on: withoutChallenge,
                  href: `/admin/competitions/${slug}?defi=sans`,
                  label: messages.adminCompetitions.withoutChallenge,
                },
              ].map((f) => (
                <Link
                  key={f.href}
                  href={f.href}
                  aria-current={f.on ? "page" : undefined}
                  className={
                    f.on
                      ? "inline-flex min-h-11 items-center rounded-full bg-brand px-4 font-semibold text-brand-foreground dark:bg-secondary dark:text-secondary-foreground"
                      : "inline-flex min-h-11 items-center rounded-full border border-border bg-background px-4 font-semibold text-foreground"
                  }
                >
                  {f.label}
                </Link>
              ))}
            </nav>
          )}
          {shownEvents.length === 0 ? (
            <p className="rounded-card bg-muted p-4 text-sm">
              {file.eventList.length === 0
                ? messages.adminCompetitions.noEvent
                : messages.admin.empty}
            </p>
          ) : (
            <ul aria-label={messages.adminCompetitions.events} className="flex flex-col gap-2">
              {shownEvents.map((e) => (
                <li key={e.slug}>
                  <Link
                    href={`/admin/${e.slug}`}
                    className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2.5"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-bold">
                        {messages.events.name(e.discipline, e.gender)} ·{" "}
                        {messages.rounds.name[e.round]}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {time!.format(new Date(e.startsAt))} ·{" "}
                        {messages.adminCompetitions.entries(e.entries)}
                      </span>
                    </span>
                    {e.round === "final" && challenged.has(e.slug) && (
                      <span className="shrink-0 rounded-full bg-nuit px-2.5 py-1 text-xs font-bold text-white">
                        {messages.adminCompetitions.challenge}
                      </span>
                    )}
                    {e.round !== "final" &&
                      !file.eventList.some(
                        (f) =>
                          f.round === "final" &&
                          f.discipline === e.discipline &&
                          f.gender === e.gender,
                      ) && (
                        <span className="rounded-full bg-gold-soft px-2.5 py-1 text-xs font-bold text-gold-ink">
                          {messages.adminCompetitions.needsFinal}
                        </span>
                      )}
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <details
            className="rounded-card border-2 border-dashed border-border p-3.5"
            open={file.eventList.length === 0 || !!error}
          >
            <summary className="flex min-h-11 cursor-pointer items-center font-bold">
              {messages.adminCompetitions.addEvent}
            </summary>
            <form action={addEventAction} className="mt-2 flex flex-col gap-3">
              <input type="hidden" name="competition" value={slug} />
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                {messages.adminCompetitions.discipline}
                <select name="discipline" required defaultValue="" className={field}>
                  <option value="" disabled>
                    {messages.adminAthletes.choose}
                  </option>
                  {loaded.disciplines.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {messages.adminAthletes.gender}
                  <select name="gender" defaultValue="F" className={field}>
                    {(["F", "M", "X"] as const).map((g) => (
                      <option key={g} value={g}>
                        {messages.events.gender[g]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {messages.adminCompetitions.round}
                  <select name="round" defaultValue="final" className={field}>
                    {ROUNDS.map((r) => (
                      <option key={r} value={r}>
                        {messages.rounds.name[r]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {messages.adminCompetitions.localStart}
                  <input type="datetime-local" name="localStart" required className={field} />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {messages.adminCompetitions.lock}
                  <select name="lockMinutes" defaultValue="5" className={field}>
                    {[0, 5, 15, 30, 60].map((m) => (
                      <option key={m} value={m}>
                        {messages.adminCompetitions.lockBefore(m)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="-mt-1.5 text-sm text-muted-foreground">
                {messages.adminCompetitions.timeHint}
              </p>
              <button
                type="submit"
                className="min-h-12 rounded-full bg-brand font-bold text-brand-foreground"
              >
                {messages.adminCompetitions.addEventSubmit}
              </button>
            </form>
          </details>
          <details className="rounded-card border-2 border-dashed border-border p-3.5">
            <summary className="flex min-h-11 cursor-pointer items-center font-bold">
              {messages.adminCompetitions.timetable.title}
            </summary>
            <TimetableForm
              competition={slug}
              year={file.startsOn.slice(0, 4)}
              disciplines={loaded.disciplines.map((d) => d.name)}
              existingSlugs={file.eventList.map((e) => e.slug)}
            />
          </details>
          <details className="rounded-card border border-border bg-card p-3.5">
            <summary className="flex min-h-11 cursor-pointer items-center font-bold">
              {messages.adminCompetitions.oddsApply}
            </summary>
            <form action={applySuggestedOddsAction} className="mt-2 flex flex-col gap-3">
              <input type="hidden" name="competition" value={slug} />
              <p className="text-sm text-muted-foreground">{messages.adminCompetitions.oddsHint}</p>
              <SubmitButton
                pendingLabel={messages.adminCompetitions.oddsApplying}
                className="min-h-11 rounded-full bg-primary px-4 font-bold text-primary-foreground"
              >
                {messages.adminCompetitions.oddsConfirm}
              </SubmitButton>
            </form>
          </details>
          <section
            id="recalcul"
            aria-labelledby="all-points"
            className="flex scroll-mt-4 flex-col gap-2 rounded-card border border-border bg-card p-3.5"
          >
            <h2 id="all-points" className="font-bold">
              {messages.adminCompetitions.recomputeTitle}
            </h2>
            <p className="text-sm text-muted-foreground">
              {messages.adminCompetitions.recomputeHint}
            </p>
            <details>
              <summary className="flex min-h-12 cursor-pointer items-center justify-center rounded-full border-2 border-border font-bold">
                {messages.adminCompetitions.recomputeOpen}
              </summary>
              <form action={recomputeCompetitionAction} className="flex flex-col gap-2 pt-2">
                <input type="hidden" name="competition" value={slug} />
                <p className="text-sm font-semibold">
                  {messages.adminCompetitions.recomputeConfirm}
                </p>
                <SubmitButton pendingLabel={messages.adminCompetitions.recomputing}>
                  {messages.adminCompetitions.recomputeSubmit}
                </SubmitButton>
              </form>
            </details>
          </section>
          <section
            aria-labelledby="manager-points"
            className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="manager-points" className="font-bold">
                {messages.adminCompetitions.managerTitle}
              </h2>
              <span className="shrink-0 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-bold text-success-text">
                {messages.adminCompetitions.managerAuto}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {messages.adminCompetitions.managerHint}
            </p>
            {loaded.managerRun !== "unknown" && (
              <p className="text-sm font-semibold">
                {loaded.managerRun
                  ? messages.adminCompetitions.managerLastRun(
                      loaded.managerRun.computedAt,
                      loaded.managerRun.teams,
                    )
                  : messages.adminCompetitions.managerNeverRun}
              </p>
            )}
            <form action={computeManagerScoresAction}>
              <input type="hidden" name="competition" value={slug} />
              <button
                type="submit"
                className="min-h-12 w-full rounded-full bg-brand font-bold text-brand-foreground"
              >
                {messages.adminCompetitions.managerCompute}
              </button>
            </form>
          </section>
        </>
      ) : (
        <>
          <form method="get" role="search" className="flex gap-2">
            <input type="hidden" name="onglet" value="engages" />
            <label htmlFor="enter-q" className="sr-only">
              {messages.startList.search}
            </label>
            <input
              id="enter-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder={messages.startList.search}
              className={`${field} flex-1`}
            />
            <button
              type="submit"
              className="min-h-12 rounded-full bg-brand px-4 font-bold text-brand-foreground"
            >
              {messages.adminLog.apply}
            </button>
          </form>
          {q && (
            <ul aria-label={messages.startList.matches} className="flex flex-col">
              {matches.length === 0 && (
                <li className="text-sm text-muted-foreground">{messages.startList.noMatch}</li>
              )}
              {matches.map((a) => (
                <li
                  key={a.athleteId}
                  className="flex min-h-12 items-center gap-3 border-b border-border py-1.5"
                >
                  <span aria-hidden="true">{flagOf(a.countryCode)}</span>
                  <span className="min-w-0 flex-1 break-words font-semibold">{a.name}</span>
                  <form action={setAthleteAction}>
                    <input type="hidden" name="competition" value={slug} />
                    <input type="hidden" name="athleteId" value={a.athleteId} />
                    <input type="hidden" name="entered" value="1" />
                    <button className="min-h-11 rounded-full bg-brand-soft px-4 text-sm font-bold text-brand-ink">
                      {messages.adminCompetitions.enter}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            {messages.adminCompetitions.enterHint}{" "}
            <Link href="/admin/athletes" className="font-semibold underline">
              {messages.adminAthletes.create}
            </Link>
          </p>
          {file.athletes.length === 0 ? (
            <p className="rounded-card bg-muted p-4 text-sm">
              {messages.adminCompetitions.noAthlete}
            </p>
          ) : (
            <ul aria-label={messages.adminCompetitions.athletesList} className="flex flex-col">
              {file.athletes.map((a) => (
                <li
                  key={a.athleteId}
                  className="flex min-h-12 items-center gap-3 border-b border-border py-1.5"
                >
                  <span aria-hidden="true">{flagOf(a.countryCode)}</span>
                  <span className="min-w-0 flex-1 break-words font-semibold">{a.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {messages.events.gender[a.gender]}
                  </span>
                  <form action={setAthleteAction}>
                    <input type="hidden" name="competition" value={slug} />
                    <input type="hidden" name="athleteId" value={a.athleteId} />
                    <input type="hidden" name="entered" value="0" />
                    <button
                      aria-label={messages.adminCompetitions.withdraw(a.name)}
                      className="grid size-11 place-items-center rounded-full text-muted-foreground"
                    >
                      ✕
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AdminShell>
  );
}
