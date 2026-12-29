import Link from "next/link";

import type {
  AdminAgenda,
  AgendaAction,
  AgendaEntry,
  TodoKind,
  TodoLine,
} from "@/application/admin-agenda";
import type { CompetitionReadiness } from "@/application/competition-readiness";
import type { AppHealth } from "@/application/app-health";
import type { AdminAction } from "@/application/list-admin-actions";
import type { TodoLevel } from "@/domain/admin-agenda";
import type { GamePulse } from "@/domain/admin-dashboard";
import { runMoment, type HealthState, type JobHealth } from "@/domain/app-health";
import { TIME_ZONE } from "@/domain/competition";
import { cn } from "@/lib/utils";

import { messages } from "../../messages.fr";

const text = messages.adminDashboard;

/** The page that sets what an event of the 48 hours still needs. */
const actionHref = (action: AgendaAction) =>
  ({
    promote: `/admin/${action.slug}`,
    prepare: `/admin/${action.slug}/depart`,
    odds: `/admin/${action.slug}/cotes`,
    challenge: `/admin/${action.slug}/frenchtrack`,
  })[action.kind];

/** The page that settles a line of « À faire ». */
function todoHref({ kind, target }: TodoLine): string {
  const pages: Record<TodoKind, string> = {
    results: "/admin",
    odds: target ? `/admin/${target}/cotes` : "/admin",
    nextRound: target ? `/admin/${target}` : "/admin",
    challenges: target ? `/admin/${target}/frenchtrack` : "/admin",
    reports: "/admin/signalements",
    athletes: "/admin/athletes/a-traiter",
    recordGaps: target ? `/admin/athletes/${target}#disciplines-title` : "/admin/athletes",
    clubs: "/admin/clubs",
    ideas: "/admin/idees?statut=received",
  };
  return pages[kind];
}

const dot: Record<TodoLevel, string> = {
  urgent: "bg-primary",
  todo: "bg-secondary",
  info: "bg-brand dark:bg-brand-soft",
};

function Check({ label, ok }: { label: string; ok: boolean | null }) {
  if (ok === null) return null;
  return (
    <li
      aria-label={text.checkState(label, ok)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold",
        ok ? "bg-success-soft text-success-ink" : "bg-primary-soft text-primary-ink",
      )}
    >
      <span aria-hidden="true">{ok ? "✓" : "!"}</span>
      {label}
    </li>
  );
}

function Entry({ entry, now }: { entry: AgendaEntry; now: Date }) {
  const { event } = entry;
  const minutes = Math.max(1, Math.floor((Date.parse(event.lockAt) - now.getTime()) / 60_000));
  const hour = new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3">
      <div className="flex items-start gap-3">
        <time dateTime={event.startsAt} className="font-game tabular-nums text-sm font-bold">
          {hour.format(new Date(event.startsAt))}
        </time>
        <span className="min-w-0 flex-1">
          <Link
            href={`/admin/${event.slug}`}
            className="block break-words font-bold underline-offset-2 hover:underline"
          >
            {messages.events.name(event.discipline, event.gender)}
            {` · ${messages.rounds.name[event.round]}`}
          </Link>
          <span className="block break-words text-xs text-muted-foreground">
            {event.competitionName}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold",
            entry.urgent
              ? "bg-countdown-very-soon text-countdown-very-soon-foreground"
              : "bg-muted text-foreground",
          )}
        >
          {text.lockIn(minutes)}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-1.5">
          <Check label={text.checks.startList} ok={entry.startList} />
          <Check label={text.checks.odds} ok={entry.odds} />
          <Check label={text.checks.frenchTrack} ok={entry.frenchTrack} />
        </ul>
        {entry.action && (
          <Link
            href={actionHref(entry.action)}
            className="inline-flex min-h-11 items-center rounded-full border border-border px-3 text-sm font-bold text-brand dark:text-secondary"
          >
            {text.action[entry.action.kind]}
          </Link>
        )}
      </div>
    </li>
  );
}

function Next48h({ days, now }: { days: NonNullable<AdminAgenda["next48h"]>; now: Date }) {
  const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" });
  return (
    <section aria-labelledby="dash-48h" className="flex flex-col gap-3">
      <h2 id="dash-48h" className="font-display text-xl font-extrabold">
        {text.next48h}
      </h2>
      {days.length === 0 ? (
        <p className="text-sm text-muted-foreground">{text.noLock}</p>
      ) : (
        days.map((day) => (
          <section
            key={day.day}
            aria-labelledby={`dash-48h-${day.day}`}
            className="flex flex-col gap-2"
          >
            <h3 id={`dash-48h-${day.day}`} className="text-sm font-bold text-muted-foreground">
              {day.when === "later"
                ? weekday.format(new Date(`${day.day}T12:00:00Z`))
                : text.when[day.when]}
            </h3>
            <ul className="flex flex-col gap-2">
              {day.entries.map((entry) => (
                <Entry key={entry.event.id} entry={entry} now={now} />
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  );
}

function Todo({ agenda }: { agenda: AdminAgenda }) {
  const total = agenda.todo.reduce((n, line) => n + line.count, 0);
  return (
    <section
      aria-labelledby="dash-todo"
      className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4"
    >
      <h2 id="dash-todo" className="flex items-baseline gap-2 font-display text-xl font-extrabold">
        {text.todo}
        {total > 0 && (
          <span className="font-game tabular-nums text-base text-muted-foreground">{total}</span>
        )}
      </h2>
      {agenda.todo.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {agenda.partial ? text.partial : text.allDone}
        </p>
      ) : (
        <>
          <ul className="flex flex-col">
            {agenda.todo.map((line) => (
              <li key={line.kind} className="border-b border-border last:border-0">
                <Link href={todoHref(line)} className="flex min-h-11 items-center gap-3 py-2">
                  <span
                    role="img"
                    aria-label={text.todoLevel[line.level]}
                    className={cn("size-2.5 shrink-0 rounded-full", dot[line.level])}
                  />
                  <span className="min-w-0 flex-1 break-words font-semibold">
                    {text.todoLine[line.kind](line.count)}
                  </span>
                  <span aria-hidden="true" className="text-muted-foreground">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {agenda.partial && <p className="text-xs text-muted-foreground">{text.partial}</p>}
        </>
      )}
    </section>
  );
}

function Gauge({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex justify-between text-sm">
        <span>{label}</span>
        <strong className="font-game tabular-nums">{text.of(done, total)}</strong>
      </p>
      <span aria-hidden="true" className="h-2 rounded-full bg-muted">
        <span
          className="block h-2 rounded-full bg-brand dark:bg-secondary"
          style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }}
        />
      </span>
    </div>
  );
}

type Tone = "up" | "down" | "neutral";

const toneOf = (change: number | null): Tone =>
  change === null || change === 0 ? "neutral" : change > 0 ? "up" : "down";

function PulseTile({
  value,
  label,
  note,
  tone = "neutral",
}: {
  value: string;
  label: string;
  note: string;
  tone?: Tone;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-muted/50 p-3">
      <span className="font-game tabular-nums text-2xl font-bold">{value}</span>
      <span className="text-sm font-semibold">{label}</span>
      <span
        className={cn(
          "text-xs",
          tone === "up"
            ? "font-semibold text-success-text"
            : tone === "down"
              ? "font-semibold text-accent-text"
              : "text-muted-foreground",
        )}
      >
        <span aria-hidden="true">{tone === "up" ? "▲ " : tone === "down" ? "▼ " : ""}</span>
        {note}
      </span>
    </li>
  );
}

/** « Pouls du jeu » (#1293): six counts from the database, each with its trend. */
function Pulse({ pulse }: { pulse: GamePulse }) {
  const { turnout, active, newPlayers, manager, predictions } = pulse;
  return (
    <section
      aria-labelledby="dash-pulse"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <h2 id="dash-pulse" className="font-display text-xl font-extrabold">
        {text.pulse}
      </h2>
      <ul className="grid grid-cols-2 gap-2">
        <PulseTile
          value={turnout.share === null ? text.unavailable : text.percent(turnout.share)}
          label={text.pulseTiles.turnout}
          note={
            turnout.share === null
              ? text.noEvening
              : turnout.change === null
                ? text.firstEvening
                : text.vsPriorEvening(text.change(turnout.change))
          }
          tone={toneOf(turnout.change)}
        />
        <PulseTile
          value={String(active.count)}
          label={text.pulseTiles.active}
          note={text.vsPriorWeek(text.change(active.change))}
          tone={toneOf(active.change)}
        />
        <PulseTile
          value={String(newPlayers.count)}
          label={text.pulseTiles.newPlayers}
          note={text.vsPriorWeek(text.change(newPlayers.change))}
          tone={toneOf(newPlayers.change)}
        />
        <PulseTile
          value={String(pulse.leagues)}
          label={text.pulseTiles.leagues}
          note={text.thisWeek}
        />
        <PulseTile
          value={String(manager.teams)}
          label={text.pulseTiles.manager}
          note={text.mercatos(manager.mercatos)}
        />
        <PulseTile
          value={String(predictions.count)}
          label={text.pulseTiles.predictions}
          note={text.eveningFinals(predictions.finals)}
        />
      </ul>
    </section>
  );
}

/** Where a scheduled workflow's runs are, on GitHub Actions. */
const GITHUB_ACTIONS = "https://github.com/pwilfried/french-track-prono/actions/workflows";
/** The pg_cron jobs of the project (Supabase picks the project). */
const SUPABASE_CRON = "https://supabase.com/dashboard/project/_/integrations/cron/jobs";

const statePill: Record<HealthState, string> = {
  ok: "bg-success-soft text-success-ink",
  watch: "bg-gold-soft text-gold-ink",
  failing: "bg-primary-soft text-primary-ink",
};

/** « Ce matin 4 h », « Il y a 12 min »… */
function ranText(at: string, now: Date): string {
  const moment = runMoment(at, now);
  if (moment.kind === "minutes") return text.ran.minutes(moment.minutes);
  const hour = text.hour(moment.hour, moment.minute);
  if (moment.kind === "date") {
    const date = new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${moment.day}T12:00:00Z`));
    return text.ran.date(date, hour);
  }
  return text.ran[moment.kind](hour);
}

function jobNote({ job, state, last }: JobHealth, now: Date): string {
  if (!last) return text.neverRan;
  const done = job in text.jobDone ? text.jobDone[job as keyof typeof text.jobDone] : null;
  return [
    ranText(last.startedAt, now),
    last.result === "failed"
      ? text.failedRun
      : state === "watch"
        ? text.lateRun
        : done && last.done > 0
          ? done(last.done)
          : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** One check: a label, a grey line, its state; a line not OK leads to the page that helps. */
function HealthRow({
  label,
  note,
  state,
  help,
}: {
  label: string;
  note: string;
  state: HealthState | null;
  help: { href: string; label: string } | null;
}) {
  return (
    <li className="flex min-h-11 items-center gap-3 border-b border-border py-2 last:border-0">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-semibold">{label}</span>
        <span className="block break-words text-xs text-muted-foreground">{note}</span>
        {help && (
          <a
            href={help.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-sm font-bold text-brand dark:text-secondary"
          >
            {help.label}
          </a>
        )}
      </span>
      {state && (
        <span
          className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-bold", statePill[state])}
        >
          {text.healthState[state]}
        </span>
      )}
    </li>
  );
}

/** « Santé de l'app » (#1294): the production errors, the scheduled jobs, the notifications. */
function Health({ health, now, sentryUrl }: { health: AppHealth; now: Date; sentryUrl: string }) {
  const sentry = { href: sentryUrl, label: text.healthHelp.sentry };
  const { errors, notifications } = health;
  return (
    <section
      aria-labelledby="dash-health"
      className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4"
    >
      <h2 id="dash-health" className="font-display text-xl font-extrabold">
        {text.health}
      </h2>
      <ul className="flex flex-col">
        <HealthRow
          label={text.healthErrors}
          note={errors.count === null ? text.errorsInSentry : text.errorsCount(errors.count)}
          state={errors.state}
          help={errors.state === "ok" ? null : sentry}
        />
        {health.jobs.map((line) => (
          <HealthRow
            key={line.job}
            label={text.jobs[line.job]}
            note={jobNote(line, now)}
            state={line.state}
            help={
              line.state === "ok"
                ? null
                : line.source === "github"
                  ? { href: `${GITHUB_ACTIONS}/${line.job}.yml`, label: text.healthHelp.github }
                  : { href: SUPABASE_CRON, label: text.healthHelp.cron }
            }
          />
        ))}
        <HealthRow
          label={text.notifications}
          note={text.notificationsWeek(notifications.sent, notifications.failed)}
          state={notifications.state}
          help={notifications.state === "ok" ? null : sentry}
        />
      </ul>
    </section>
  );
}

/**
 * The blocks of the back-office home (#379, #1292); a block that could not be read is left out.
 */
export function DashboardView({
  competition,
  daysLeft,
  now,
  agenda,
  readiness,
  pulse,
  health,
  sentryUrl,
  recent,
  hasDevice,
}: {
  competition: { slug: string; name: string; city: string | null };
  daysLeft: number;
  now: Date;
  agenda: AdminAgenda | null;
  readiness: CompetitionReadiness | null;
  pulse: GamePulse | null;
  health: AppHealth | null;
  sentryUrl: string;
  recent: AdminAction[];
  /** One of the admin's devices gets the notifications; null when it could not be read. */
  hasDevice: boolean | null;
}) {
  const time = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 font-bold text-primary-foreground"
        >
          {text.enterEvening}
        </Link>
        <Link
          href="/admin/competitions/nouvelle"
          className="inline-flex min-h-11 items-center rounded-full border-2 border-border px-4 font-bold"
        >
          {text.newCompetition}
        </Link>
      </div>

      {hasDevice === false && (
        <div className="flex flex-col items-start rounded-2xl bg-gold-soft px-4 pt-3 pb-1 text-sm text-gold-ink">
          <p>{text.noDevice}</p>
          <Link
            href="/profil/reglages"
            className="inline-flex min-h-11 items-center font-bold underline underline-offset-2"
          >
            {text.turnOnDevice}
          </Link>
        </div>
      )}

      {agenda && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {agenda.next48h && <Next48h days={agenda.next48h} now={now} />}
          <Todo agenda={agenda} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {pulse && <Pulse pulse={pulse} />}
        <section
          aria-labelledby="dash-next"
          className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <h2 id="dash-next" className="font-display text-xl font-extrabold">
            {text.next}
          </h2>
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="rounded-full bg-secondary px-2.5 py-0.5 font-game tabular-nums text-sm font-bold text-secondary-foreground">
              {text.daysLeft(daysLeft)}
            </span>
            <Link
              href={`/admin/competitions/${competition.slug}`}
              className="font-bold underline-offset-2 hover:underline"
            >
              {competition.name}
            </Link>
          </p>
          {readiness && (
            <>
              <p className="text-sm text-muted-foreground">
                {text.finals(competition.city ?? "", readiness.finals)}
              </p>
              <Gauge
                label={text.startLists}
                done={readiness.withStartList}
                total={readiness.finals}
              />
              <Gauge label={text.odds} done={readiness.withOdds} total={readiness.finals} />
            </>
          )}
        </section>
      </div>

      {health && <Health health={health} now={now} sentryUrl={sentryUrl} />}

      <section
        aria-labelledby="dash-recent"
        className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="dash-recent" className="font-display text-xl font-extrabold">
            {text.recent}
          </h2>
          <Link
            href="/admin/historique"
            className="text-sm font-bold text-brand dark:text-secondary"
          >
            {text.allActions}
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.noAction}</p>
        ) : (
          <ol className="flex flex-col">
            {recent.map((action) => (
              <li
                key={action.id}
                className="flex flex-wrap items-baseline gap-x-3 border-b border-border py-2 text-sm last:border-0"
              >
                <time
                  dateTime={action.at}
                  className="w-28 font-game tabular-nums text-xs text-muted-foreground"
                >
                  {time.format(new Date(action.at))}
                </time>
                <span className="flex-1 font-semibold">
                  {action.merged
                    ? messages.adminLog.merge.title
                    : messages.adminLog.kind[action.kind]}
                  {action.event
                    ? ` · ${messages.events.name(action.event.discipline, action.event.gender)}`
                    : ""}
                </span>
                <span className="text-xs text-muted-foreground">{action.admin?.pseudo ?? ""}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
