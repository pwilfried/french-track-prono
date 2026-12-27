import Link from "next/link";

import {
  listAdminEvenings,
  type AdminEvenings,
  type EveningBlock,
  type EveningRow,
} from "@/application/admin-evenings";
import { getRestEffects, type RestEffects } from "@/application/cancel-event";
import { UseCaseError } from "@/application/errors";
import { CancelRest } from "@/components/admin/cancel-rest";
import { ErrorNotice } from "@/components/error-notice";
import type { EveningTab, EveningWhen, Step } from "@/domain/admin-evenings";
import { TIME_ZONE } from "@/domain/competition";
import { cn } from "@/lib/utils";
import {
  createSupabaseEventCancellationRepository,
  createSupabaseFrenchTrackRepository,
  createSupabaseReadinessReader,
  createSupabaseResultBacklog,
} from "@/infra";

import { loadSeasonCutover } from "../competition";
import { messages } from "../messages.fr";
import { cancelRestAction } from "./[slug]/actions";
import { AdminShell } from "./competitions/admin-shell";
import { adminOnly } from "./guard";

const text = messages.admin;
const checks = messages.adminDashboard.checks;

/** The folded parts, with their address (`?onglet=`); « À traiter » is always shown. */
const FOLDED: { tab: Exclude<EveningTab, "todo">; param: string }[] = [
  { tab: "upcoming", param: "a-venir" },
  { tab: "done", param: "terminees" },
];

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
      {event.cancellation ? (
        <p className="text-sm font-bold break-words text-gold-ink">
          {text.cancelled(messages.cancellation.why(event.cancellation))}
        </p>
      ) : (
        <ul aria-label={text.steps} className="flex flex-wrap gap-1.5">
          <StepPill label={checks.startList} step={steps.startList} />
          <StepPill label={checks.odds} step={steps.odds} />
          <StepPill label={checks.frenchTrack} step={steps.frenchTrack} />
          <StepPill label={checks.result} step={steps.result} />
        </ul>
      )}
      {row.qualify && (
        <p className="text-sm font-bold text-primary-ink">
          <span aria-hidden="true">! </span>
          {text.qualify[row.qualify]}
        </p>
      )}
    </li>
  );
}

type Rest = Map<string, RestEffects | null>;

function Blocks({
  blocks,
  empty,
  now,
  rest,
}: {
  blocks: EveningBlock[];
  empty: string;
  now: Date;
  rest: Rest;
}) {
  return blocks.length === 0 ? (
    <p className="rounded-card bg-muted p-4">{empty}</p>
  ) : (
    <>
      {blocks.map((block) => (
        <Block key={`${block.day}-${block.competitionSlug}`} block={block} now={now} rest={rest} />
      ))}
    </>
  );
}

function Block({ block, now, rest }: { block: EveningBlock; now: Date; rest: Rest }) {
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
      {block.toEnter > 0 && (
        <Link
          href={`/admin/competitions/${block.competitionSlug}/resultats`}
          className="flex min-h-11 items-center justify-center rounded-full border-2 border-primary px-4 text-center font-extrabold"
        >
          {messages.eveningResults.enter}
        </Link>
      )}
      {block.cancelRest && (
        <CancelRest
          slug={block.competitionSlug}
          competition={block.competitionName}
          effects={rest.get(block.competitionSlug) ?? null}
          action={cancelRestAction}
        />
      )}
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
  try {
    return await listAdminEvenings({
      backlog: createSupabaseResultBacklog(client),
      readiness: createSupabaseReadinessReader(client),
      frenchTrack: createSupabaseFrenchTrackRepository(client),
    }).execute({ now, cutover: await loadSeasonCutover() });
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

/** What « Annuler le reste » changes, by competition offering it; null when it could not be read. */
async function loadRest(
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
  evenings: AdminEvenings,
): Promise<Rest> {
  const slugs = Object.values(evenings.tabs)
    .flat()
    .filter((block) => block.cancelRest)
    .map((block) => block.competitionSlug);
  const effects = getRestEffects({
    cancellations: createSupabaseEventCancellationRepository(client),
  });
  return new Map(
    await Promise.all(
      slugs.map(async (competitionSlug) => {
        try {
          return [competitionSlug, await effects.execute({ competitionSlug })] as const;
        } catch (error) {
          if (error instanceof UseCaseError) return [competitionSlug, null] as const;
          throw error;
        }
      }),
    ),
  );
}

/**
 * Back-office « Soirées » (#1301): every competition, evening by evening, each event with its
 * steps (start list, odds, FrenchTrack, result).
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string; annulees?: string }>;
}) {
  const { client } = await adminOnly();
  const { onglet, annulees } = await searchParams;
  const wanted = FOLDED.find((t) => t.param === onglet)?.tab;
  const now = new Date();
  const loaded = await load(client, now);
  const rest: Rest = loaded === "error" ? new Map() : await loadRest(client, loaded);
  const cancelled = /^\d{1,3}$/.test(annulees ?? "") ? Number(annulees) : 0;

  return (
    <AdminShell title={text.title} section="results">
      <p className="text-sm text-muted-foreground">{text.intro}</p>
      {cancelled > 0 && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.cancelRest.done(cancelled)}
        </p>
      )}
      {loaded === "error" ? (
        <ErrorNotice retryHref="/admin" message={messages.errors.EVENTS_UNAVAILABLE} />
      ) : (
        <>
          <Blocks blocks={loaded.tabs.todo} empty={text.emptyTab.todo} now={now} rest={rest} />
          {FOLDED.map(({ tab }) => (
            <details
              key={tab}
              open={wanted === tab}
              className="group rounded-card border border-border bg-card"
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 font-bold [&::-webkit-details-marker]:hidden">
                <span>
                  {text.tab[tab]} ({loaded.tabs[tab].length})
                </span>
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="transition-transform group-open:rotate-180 motion-reduce:transition-none"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <div className="flex flex-col gap-3 px-3 pb-3">
                <Blocks
                  blocks={loaded.tabs[tab]}
                  empty={text.emptyTab[tab]}
                  now={now}
                  rest={rest}
                />
              </div>
            </details>
          ))}
          {loaded.enter && (
            <div className="sticky bottom-4">
              <EnterButton enter={loaded.enter} />
            </div>
          )}
        </>
      )}
    </AdminShell>
  );
}
