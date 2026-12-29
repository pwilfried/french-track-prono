import Link from "next/link";
import { notFound } from "next/navigation";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { getCompetitionFile } from "@/application/list-competitions";
import { listManagerScoreRuns } from "@/application/manager-score-runs";
import { getNationalTeamState } from "@/application/national-team-admin";
import { getPentathlonState } from "@/application/pentathlon-admin";
import { searchAthletesPage } from "@/application/list-athletes";
import { SubmitButton } from "@/components/account/submit-button";
import { FilterChips } from "@/components/ui/filter-chips";
import { ViewTabs, tabPanelProps } from "@/components/ui/view-tabs";
import { ErrorNotice } from "@/components/error-notice";
import { VenueChip } from "@/components/events/venue-chip";
import { finalsWithoutChallenge } from "@/domain/admin-backlog";
import type { ChampionshipGameState } from "@/domain/championship-game";
import { TIME_ZONE, parisDay } from "@/domain/competition";
import { daySummary, groupByDay, openDay, searchEntrants } from "@/domain/program-days";
import { CountryFlag } from "@/components/athletes/country-flag";
import { ROUNDS } from "@/domain/rounds";
import { seasonOf } from "@/domain/season";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseCompetitionAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseFrenchTrackRepository,
  createSupabaseManagerScoreRunRepository,
  createSupabaseNationalTeamAdminRepository,
  createSupabasePentathlonAdminRepository,
} from "@/infra";

import { loadSeasonCutover } from "../../../competition";
import { messages } from "../../../messages.fr";
import { adminOnly } from "../../guard";
import {
  addEventAction,
  applySuggestedOddsAction,
  computeManagerScoresAction,
  duplicateCompetitionAction,
  publishCompetitionAction,
  recomputeCompetitionAction,
  setAthleteAction,
} from "../actions";
import { ActionNotice, AdminShell } from "../admin-shell";
import { storiesHref, storyEveningsByDay } from "../../stories/story-view";
import { undoProgramImportAction } from "./program-pdf-actions";
import { ProgramPdfForm } from "./program-pdf-form";
import { TimetableForm } from "./timetable-form";
import { singleParams } from "@/app/search-params";

/** Athletes proposed when the admin searches one to add. */
const MATCHES_SHOWN = 8;

const field = "min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base";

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
    // The state of each championship game on its line: none shown when it cannot be read.
    const unread = (error: unknown) => {
      if (error instanceof UseCaseError) return null;
      throw error;
    };
    const [nationalTeam, pentathlon] = await Promise.all([
      getNationalTeamState({ nationalTeams: createSupabaseNationalTeamAdminRepository(client) })
        .execute({ competitionSlug: slug })
        .catch(unread),
      getPentathlonState({ pentathlons: createSupabasePentathlonAdminRepository(client) })
        .execute({ competitionSlug: slug })
        .catch(unread),
    ]);
    return { file, disciplines, athletes, challenged, managerRun, nationalTeam, pentathlon };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "COMPETITION_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

/** A championship game in « À préparer en plus », with its state (#2339, #2342). */
function GameLine({
  href,
  name,
  help,
  state,
}: {
  href: string;
  name: string;
  help: string;
  state: ChampionshipGameState | null;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-11 items-center gap-3 rounded-2xl border-2 border-border bg-card px-3.5 py-2"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{name}</span>
          <span className="text-xs text-muted-foreground">{help}</span>
        </span>
        {state && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
              state === "published" ? "bg-success/15 text-success-text" : "bg-muted text-foreground"
            }`}
          >
            {messages.adminCompetitions.extras.gameState[state]}
          </span>
        )}
      </Link>
    </li>
  );
}

/**
 * « Programme créé » (#2057, boards/2057): what the import of the start list PDF wrote, and
 * « Tout annuler » while nobody predicted (also in the Historique).
 */
function ProgramDone({ competition, counts }: { competition: string; counts: string }) {
  const text = messages.adminCompetitions.programPdf.done;
  const [created = 0, updated = 0, entries = 0, athletes = 0] = counts
    .split("-")
    .map((n) => Math.max(0, Number(n) || 0));
  return (
    <section
      aria-labelledby="program-done"
      className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="program-done" className="font-display text-2xl uppercase">
        {text.title}
      </h2>
      <p role="status" className="font-bold">
        {text.summary(created, updated, entries, athletes)}
      </p>
      <p className="text-sm text-muted-foreground">{text.lockHint}</p>
      <form action={undoProgramImportAction} className="flex flex-col gap-2">
        <input type="hidden" name="competition" value={competition} />
        <SubmitButton variant="outline" pendingLabel={text.undoing}>
          {text.undo}
        </SubmitButton>
        <p className="text-sm text-muted-foreground">{text.undoHint}</p>
      </form>
    </section>
  );
}

export default async function AdminCompetitionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    onglet?: string;
    jour?: string;
    rech?: string;
    q?: string;
    enregistre?: string;
    erreur?: string;
    manager?: string;
    recalcul?: string;
    cotes?: string;
    "sans-marque"?: string;
    defi?: string;
    publiee?: string;
    programme?: string;
  }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const search = singleParams(await searchParams);
  const view =
    search.onglet === "engages" || search.onglet === "reglages" ? search.onglet : "programme";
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
  const { file, challenged, nationalTeam, pentathlon } = loaded;
  const shownEvents = withoutChallenge
    ? finalsWithoutChallenge(
        file.eventList.map((e) => ({ ...e, id: e.slug })),
        challenged,
      )
    : file.eventList;
  const nowIso = new Date().toISOString();
  const programDays = groupByDay(shownEvents);
  // Every event counts, not only those the filter shows; a draft has no story (#2901).
  const storyEveningOf = file.draft
    ? new Map<string, string>()
    : storyEveningsByDay(file.eventList);
  const opened = openDay(
    programDays.map((d) => d.day),
    parisDay(nowIso),
  );
  const dayName = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const entrantSearch = (search.rech ?? "").slice(0, 60);
  const entrantDay =
    programDays.find((d) => d.day === search.jour)?.day ?? opened ?? programDays[0]?.day ?? "";
  // A search runs over every day; without one, the chosen day only.
  const entrantEvents = searchEntrants(
    (entrantSearch
      ? shownEvents
      : (programDays.find((d) => d.day === entrantDay)?.events ?? [])
    ).map((e) => ({
      ...e,
      label: `${messages.events.name(e.discipline, e.gender)} · ${messages.rounds.name[e.round]}`,
    })),
    entrantSearch,
  );
  const dayShort = new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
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
      {search.programme !== undefined && !error && (
        <ProgramDone competition={slug} counts={search.programme} />
      )}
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
      <section aria-labelledby="competition-extras" className="flex flex-col gap-2">
        <h2 id="competition-extras" className="font-display text-xl font-bold uppercase">
          {messages.adminCompetitions.extras.title}
        </h2>
        <ul className="flex flex-col gap-2">
          <li>
            <Link
              href="/admin/manager/express"
              className="flex min-h-11 flex-col rounded-2xl border-2 border-border bg-card px-3.5 py-2"
            >
              <span className="font-semibold">{messages.adminCompetitions.extras.express}</span>
              <span className="text-xs text-muted-foreground">
                {messages.adminCompetitions.extras.expressHelp}
              </span>
            </Link>
          </li>
          <GameLine
            href={`/admin/competitions/${slug}/selection`}
            name={messages.adminCompetitions.extras.nationalTeam}
            help={messages.adminCompetitions.extras.nationalTeamHelp}
            state={nationalTeam}
          />
          <GameLine
            href={`/admin/competitions/${slug}/pentathlon`}
            name={messages.adminCompetitions.extras.pentathlon}
            help={messages.adminCompetitions.extras.pentathlonHelp}
            state={pentathlon}
          />
        </ul>
      </section>
      <ViewTabs
        label={messages.adminCompetitions.tabs}
        idPrefix="file"
        panelId="file-panel"
        selected={view}
        tabs={[
          {
            id: "programme",
            label: messages.adminCompetitions.programmeTab,
            href: `/admin/competitions/${slug}`,
          },
          {
            id: "engages",
            label: messages.adminCompetitions.athletesTab(file.athletes.length),
            href: `/admin/competitions/${slug}?onglet=engages`,
          },
          {
            id: "reglages",
            label: messages.adminCompetitions.settingsTab,
            href: `/admin/competitions/${slug}?onglet=reglages`,
          },
        ]}
      />
      <div id="file-panel" className="flex flex-col gap-4" {...tabPanelProps(3, "file", view)}>
        {view === "programme" ? (
          <>
            {file.eventList.length > 0 && (
              <FilterChips
                label={messages.admin.filters}
                selected={withoutChallenge ? "sans" : "all"}
                chips={[
                  { id: "all", label: messages.adminCompetitions.allEvents },
                  { id: "sans", label: messages.adminCompetitions.withoutChallenge },
                ]}
                hrefOf={(id) =>
                  id === "sans"
                    ? `/admin/competitions/${slug}?defi=sans`
                    : `/admin/competitions/${slug}`
                }
              />
            )}
            {shownEvents.length === 0 ? (
              <p className="rounded-card bg-muted p-4 text-sm">
                {file.eventList.length === 0
                  ? messages.adminCompetitions.noEvent
                  : messages.admin.empty}
              </p>
            ) : (
              <section
                aria-label={messages.adminCompetitions.events}
                className="flex flex-col gap-3"
              >
                {programDays.map((d) => {
                  const summary = daySummary(d.events, nowIso);
                  return (
                    <details
                      key={d.day}
                      open={d.day === opened}
                      className="rounded-2xl border border-border bg-card"
                    >
                      <summary className="flex min-h-12 cursor-pointer flex-wrap items-center justify-end gap-x-2 px-3.5 py-0.5 font-bold">
                        <span className="mr-auto py-2.5 first-letter:uppercase">
                          {dayName.format(new Date(`${d.day}T12:00:00Z`))}
                        </span>
                        <span className="text-sm font-semibold text-muted-foreground">
                          {d.day === opened || !summary.allDone
                            ? messages.adminCompetitions.dayEvents(d.events.length)
                            : messages.adminCompetitions.dayDone(d.events.length)}
                        </span>
                        {d.day !== opened && summary.toEnter > 0 && (
                          <span
                            data-testid="day-to-enter"
                            className="shrink-0 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white"
                          >
                            {messages.adminCompetitions.dayToEnter(summary.toEnter)}
                          </span>
                        )}
                        {storyEveningOf.has(d.day) && (
                          <Link
                            href={storiesHref({
                              competition: slug,
                              day: storyEveningOf.get(d.day)!,
                              from: slug,
                            })}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-brand underline dark:text-secondary"
                          >
                            {messages.adminStories.title}
                          </Link>
                        )}
                      </summary>
                      <ul className="flex flex-col gap-2 p-2 pt-0">
                        {d.events.map((e) => (
                          <li key={e.slug}>
                            <Link
                              href={`/admin/${e.slug}`}
                              className="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5"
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
                              {e.nextToChoose && (
                                <span className="rounded-full bg-gold-soft px-2.5 py-1 text-xs font-bold text-gold-ink">
                                  {messages.adminCompetitions.nextToChoose}
                                </span>
                              )}
                              <span aria-hidden="true">›</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </details>
                  );
                })}
              </section>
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
                {messages.adminCompetitions.programPdf.title}
              </summary>
              <ProgramPdfForm
                competition={slug}
                city={file.city}
                startsOn={file.startsOn}
                endsOn={file.endsOn}
              />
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
                <p className="text-sm text-muted-foreground">
                  {messages.adminCompetitions.oddsHint}
                </p>
                <SubmitButton
                  pendingLabel={messages.adminCompetitions.oddsApplying}
                  className="min-h-11 rounded-full bg-primary px-4 font-bold text-primary-foreground"
                >
                  {messages.adminCompetitions.oddsConfirm}
                </SubmitButton>
              </form>
            </details>
          </>
        ) : view === "engages" ? (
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
                    <span aria-hidden="true">
                      <CountryFlag code={a.countryCode} />
                    </span>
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
            {programDays.length > 0 && (
              <section
                aria-label={messages.adminCompetitions.byEvent}
                className="flex flex-col gap-3"
              >
                <h2 className="font-bold">{messages.adminCompetitions.byEvent}</h2>
                <FilterChips
                  label={messages.adminCompetitions.byEventDays}
                  selected={entrantDay}
                  chips={programDays.map((d) => ({
                    id: d.day,
                    label: dayShort.format(new Date(`${d.day}T12:00:00Z`)),
                  }))}
                  hrefOf={(id) => `/admin/competitions/${slug}?onglet=engages&jour=${id}`}
                />
                <form method="get" role="search" className="flex gap-2">
                  <input type="hidden" name="onglet" value="engages" />
                  <label htmlFor="entrant-q" className="sr-only">
                    {messages.adminCompetitions.byEventSearch}
                  </label>
                  <input
                    id="entrant-q"
                    type="search"
                    name="rech"
                    maxLength={60}
                    defaultValue={entrantSearch}
                    placeholder={messages.adminCompetitions.byEventSearch}
                    className={`${field} flex-1`}
                  />
                  <button
                    type="submit"
                    className="min-h-12 rounded-full bg-brand px-4 font-bold text-brand-foreground"
                  >
                    {messages.adminLog.apply}
                  </button>
                </form>
                {entrantEvents.length === 0 ? (
                  <p className="rounded-card bg-muted p-4 text-sm">
                    {messages.adminCompetitions.byEventNone}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {entrantEvents.map((e) => (
                      <li key={e.slug}>
                        <details
                          open={!!entrantSearch}
                          className="rounded-2xl border border-border bg-card"
                        >
                          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-3.5 py-2">
                            <span className="min-w-0 break-words font-bold">{e.label}</span>
                            <span className="shrink-0 text-sm font-semibold text-muted-foreground">
                              {messages.adminCompetitions.entrantsCount(e.entrants.length)}
                            </span>
                          </summary>
                          {e.entrants.length === 0 ? (
                            <p className="px-3.5 pb-3 text-sm text-muted-foreground">
                              {messages.adminCompetitions.byEventEmpty}
                            </p>
                          ) : (
                            <ul className="flex flex-col px-3.5 pb-2">
                              {e.entrants.map((a) => (
                                <li
                                  key={a.athleteId}
                                  className="flex min-h-11 items-center gap-3 border-t border-border py-1.5"
                                >
                                  <span aria-hidden="true">
                                    <CountryFlag code={a.countryCode} />
                                  </span>
                                  <span className="min-w-0 flex-1 break-words">{a.name}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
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
                    <span aria-hidden="true">
                      <CountryFlag code={a.countryCode} />
                    </span>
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
        ) : (
          <>
            <Link
              href={`/admin/competitions/${slug}/modifier`}
              className="flex min-h-12 items-center justify-center rounded-full border-2 border-border font-bold"
            >
              {messages.adminCompetitions.edit}
            </Link>
            <section
              aria-labelledby="all-points"
              className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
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
            <section
              aria-labelledby="duplicate-competition"
              className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
            >
              <h2 id="duplicate-competition" className="font-bold">
                {messages.adminCompetitions.duplicate.title}
              </h2>
              <p className="text-sm text-muted-foreground">
                {messages.adminCompetitions.duplicate.hint}
              </p>
              <form action={duplicateCompetitionAction}>
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="name" value={file.name} />
                <SubmitButton
                  pendingLabel={messages.adminCompetitions.duplicate.pending}
                  className="min-h-12 w-full rounded-full border border-border font-bold"
                >
                  {messages.adminCompetitions.duplicate.submit}
                </SubmitButton>
              </form>
            </section>
          </>
        )}
      </div>
    </AdminShell>
  );
}
