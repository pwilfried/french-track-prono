import Link from "next/link";

import {
  listAdminEvenings,
  type AdminEvenings,
  type EveningBlock,
  type EveningRow,
} from "@/application/admin-evenings";
import { UseCaseError } from "@/application/errors";
import { ErrorNotice } from "@/components/error-notice";
import type { EveningTab, EveningWhen, Step } from "@/domain/admin-evenings";
import { TIME_ZONE } from "@/domain/competition";
import { cn } from "@/lib/utils";
import {
  createPublicSupabaseClient,
  createSupabaseFrenchTrackRepository,
  createSupabaseReadinessReader,
  createSupabaseResultBacklog,
} from "@/infra";

import { loadSeasonCutover } from "../competition";
import { messages } from "../messages.fr";
import { AdminShell } from "./competitions/admin-shell";
import { adminOnly } from "./guard";

const text = messages.admin;
const checks = messages.adminDashboard.checks;

/** The tabs, with their address (`?onglet=`); « À traiter » is the default. */
const TABS: { tab: EveningTab; param: string | null }[] = [
  { tab: "todo", param: null },
  { tab: "upcoming", param: "a-venir" },
  { tab: "done", param: "terminees" },
];
const tabHref = (param: string | null) => (param ? `/admin?onglet=${param}` : "/admin");

const stepStyle: Record<Step, string> = {
  done: "bg-success-soft text-success-ink",
  missing: "bg-primary-soft text-primary-ink",
  later: "bg-muted text-muted-foreground",
  none: "bg-muted text-muted-foreground opacity-60",
};
const stepMark: Record<Step, string> = { done: "✓", missing: "!", later: "·", none: "·" };

const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const date = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const dayName = (day: string) => date.format(new Date(`${day}T12:00:00Z`));
const capitalized = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Hier soir », « Ce soir », « Demain », or the date. */
function eveningName(day: string, when: EveningWhen): string {
  return when === "other" ? capitalized(dayName(day)) : text.when[when];
}

function StepPill({ label, step }: { label: string; step: Step }) {
  return (
    <li
      aria-label={text.step(label, step)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold",
        stepStyle[step],
      )}
    >
      <span aria-hidden="true">{stepMark[step]}</span>
      {label}
    </li>
  );
}

function Row({ row, now }: { row: EveningRow; now: Date }) {
  const { event, steps } = row;
  const minutes = Math.max(1, Math.floor((Date.parse(event.lockAt) - now.getTime()) / 60_000));
  return (
    <li className="flex flex-col gap-2 border-t border-border p-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <time dateTime={event.startsAt} className="pt-0.5 font-mono text-sm font-bold">
          {hour.format(new Date(event.startsAt))}
        </time>
        <Link
          href={`/admin/${event.slug}`}
          className="min-w-0 flex-1 break-words font-bold underline-offset-2 hover:underline"
        >
          {messages.events.name(event.discipline, event.gender)}
          {` · ${messages.rounds.name[event.round]}`}
        </Link>
        {row.urgent && (
          <span className="shrink-0 rounded-full bg-countdown-very-soon px-2 py-0.5 text-xs font-bold text-countdown-very-soon-foreground">
            {messages.adminDashboard.lockIn(minutes)}
          </span>
        )}
      </div>
      <ul aria-label={text.steps} className="flex flex-wrap gap-1.5">
        <StepPill label={checks.startList} step={steps.startList} />
        <StepPill label={checks.odds} step={steps.odds} />
        <StepPill label={checks.frenchTrack} step={steps.frenchTrack} />
        <StepPill label={checks.result} step={steps.result} />
      </ul>
      {row.qualify && (
        <p className="text-sm font-bold text-primary-ink">
          <span aria-hidden="true">! </span>
          {text.qualify[row.qualify]}
        </p>
      )}
    </li>
  );
}

function Block({ block, now }: { block: EveningBlock; now: Date }) {
  const id = `soiree-${block.day}-${block.competitionSlug}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="min-w-0 break-words font-display text-lg font-extrabold">
          {text.block(eveningName(block.day, block.when), block.competitionName)}
        </h2>
        <span className="flex flex-wrap gap-1.5">
          {block.toEnter > 0 && (
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-extrabold text-primary-foreground">
              {text.toEnter(block.toEnter)}
            </span>
          )}
          {block.toPrepare > 0 && (
            <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-extrabold text-gold-ink">
              {text.toPrepare(block.toPrepare)}
            </span>
          )}
        </span>
      </div>
      <ul className="rounded-card border border-border bg-card">
        {block.rows.map((row) => (
          <Row key={row.event.id} row={row} now={now} />
        ))}
      </ul>
    </section>
  );
}

/** « Saisir la soirée d'hier · n épreuves → »: the oldest evening first, then chained (#1208). */
function EnterButton({ enter }: { enter: NonNullable<AdminEvenings["enter"]> }) {
  const which =
    enter.when === "other" ? text.enterDay(dayName(enter.day)) : text.enterWhen[enter.when];
  return (
    <Link
      href={`/admin/${enter.slug}`}
      className="flex min-h-12 items-center justify-center rounded-full bg-primary px-4 text-center font-extrabold text-primary-foreground"
    >
      {text.enterEvening(which, enter.count)}
    </Link>
  );
}

async function load(
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
  now: Date,
): Promise<AdminEvenings | "error"> {
  const publicClient = createPublicSupabaseClient();
  try {
    return await listAdminEvenings({
      backlog: createSupabaseResultBacklog(publicClient),
      readiness: createSupabaseReadinessReader(publicClient),
      frenchTrack: createSupabaseFrenchTrackRepository(client),
    }).execute({ now, cutover: await loadSeasonCutover() });
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

/**
 * Back-office « Soirées » (#1301): every competition, evening by evening, each event with its
 * steps (start list, odds, FrenchTrack, result).
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string }>;
}) {
  const { client } = await adminOnly();
  const { onglet } = await searchParams;
  const wanted = TABS.find((t) => t.param === onglet)?.tab ?? "todo";
  const now = new Date();
  const loaded = await load(client, now);

  return (
    <AdminShell title={text.title} section="results">
      <p className="text-sm text-muted-foreground">{text.intro}</p>
      {loaded === "error" ? (
        <ErrorNotice retryHref="/admin" message={messages.errors.EVENTS_UNAVAILABLE} />
      ) : (
        <>
          <nav aria-label={text.filters} className="-mx-4 flex gap-2 overflow-x-auto px-4">
            {TABS.map(({ tab, param }) => (
              <Link
                key={tab}
                href={tabHref(param)}
                aria-current={tab === wanted ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 font-semibold",
                  tab === wanted
                    ? "bg-brand text-brand-foreground dark:bg-secondary dark:text-secondary-foreground"
                    : "border border-border bg-background text-foreground",
                )}
              >
                {tab === "todo"
                  ? text.tab.todo(loaded.tabs.todo.reduce((n, b) => n + b.toEnter + b.toPrepare, 0))
                  : text.tab[tab]}
              </Link>
            ))}
          </nav>
          {loaded.tabs[wanted].length === 0 ? (
            <p className="rounded-card bg-muted p-4">{text.emptyTab[wanted]}</p>
          ) : (
            loaded.tabs[wanted].map((block) => (
              <Block key={`${block.day}-${block.competitionSlug}`} block={block} now={now} />
            ))
          )}
          {wanted === "todo" && loaded.enter && (
            <div className="sticky bottom-4">
              <EnterButton enter={loaded.enter} />
            </div>
          )}
        </>
      )}
    </AdminShell>
  );
}
