import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { listEvents } from "@/application/list-events";
import { listResultBacklog } from "@/application/result-backlog";
import { ErrorNotice } from "@/components/error-notice";
import { TIME_ZONE } from "@/domain/competition";
import { eventPhase } from "@/domain/countdown";
import type { EventSummary } from "@/domain/event";
import { cn } from "@/lib/utils";
import {
  createPublicSupabaseClient,
  createSupabaseEventReader,
  createSupabasePointsRepository,
  createSupabaseReadinessReader,
  createSupabaseResultBacklog,
} from "@/infra";

import { currentCompetition } from "../competition";
import { messages } from "../messages.fr";
import { AdminShell } from "./competitions/admin-shell";
import { adminOnly } from "./guard";

type State = "open" | "todo" | "entered" | "scored";
const STATES: State[] = ["open", "todo", "entered", "scored"];
const tagStyle: Record<State, string> = {
  open: "bg-brand-soft text-brand-ink",
  todo: "bg-muted text-foreground",
  entered: "bg-secondary/40 text-foreground",
  scored: "bg-success/20 text-success-text",
};

/** The current competition, and the results left to enter in every competition (#1208). */
async function load(
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
  now: Date,
  oddsMissing: boolean,
) {
  const competition = await currentCompetition();
  const publicClient = createPublicSupabaseClient();
  try {
    const [events, progress, evenings, readiness] = await Promise.all([
      listEvents({ events: createSupabaseEventReader(publicClient) }).execute({
        competitionSlug: competition.slug,
        withRounds: true,
      }),
      createSupabasePointsRepository(client).progress(competition.slug),
      listResultBacklog({ backlog: createSupabaseResultBacklog(publicClient) }).execute({ now }),
      oddsMissing ? createSupabaseReadinessReader(publicClient).readiness(competition.slug) : null,
    ]);
    return { events, progress, evenings, withOdds: new Set(readiness?.withOdds ?? []) };
  } catch (error) {
    if (error instanceof UseCaseError) return "error" as const;
    throw error;
  }
}

/** One event of the list, to its admin page. */
function EventLine({ event, when, state }: { event: EventSummary; when: string; state: State }) {
  return (
    <Link
      href={`/admin/${event.slug}`}
      className="flex min-h-16 items-center gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <span className="min-w-0 flex-1">
        <span className="block break-words font-bold">
          {messages.events.name(event.discipline, event.gender)}
          {event.round !== "final" && ` · ${messages.rounds.name[event.round]}`}
        </span>
        <span className="block break-words text-sm text-muted-foreground first-letter:uppercase">
          {when}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-extrabold",
          tagStyle[state],
        )}
      >
        {messages.admin.state[state]}
      </span>
    </Link>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ etat?: string; cotes?: string }>;
}) {
  const { client } = await adminOnly();
  const competition = await currentCompetition();
  const { etat, cotes } = await searchParams;
  const wanted = STATES.find((s) => s === etat) ?? "todo";
  // « Finales sans cotes » on the dashboard (#1208): the open finals without odds only.
  const oddsMissing = wanted === "open" && cotes === "manquantes";
  const now = new Date();
  const loaded = await load(client, now, oddsMissing);

  const stateOf = (event: EventSummary): State =>
    eventPhase(now, event.lockAt) === "open"
      ? "open"
      : loaded !== "error" && loaded.progress.scored.includes(event.id)
        ? "scored"
        : loaded !== "error" && loaded.progress.withResult.includes(event.id)
          ? "entered"
          : "todo";
  const all = loaded === "error" ? [] : loaded.events;
  const evenings = loaded === "error" ? [] : loaded.evenings;
  const backlog = evenings.reduce((n, evening) => n + evening.events.length, 0);
  // « À saisir » counts every competition; the other states, the current one.
  const count = (state: State) =>
    state === "todo" ? backlog : all.filter((e) => stateOf(e) === state).length;
  const shown = all.filter(
    (e) =>
      stateOf(e) === wanted &&
      (!oddsMissing || (e.round === "final" && loaded !== "error" && !loaded.withOdds.has(e.id))),
  );
  const day = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const hour = new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
  const time = new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });

  return (
    <AdminShell title={messages.admin.title} section="results">
      <p className="text-sm text-muted-foreground">
        {wanted === "todo"
          ? messages.admin.backlogSubtitle(backlog)
          : messages.admin.subtitle(
              competition.name,
              all.filter((e) => eventPhase(now, e.lockAt) === "locked").length,
            )}
      </p>
      {loaded === "error" ? (
        <ErrorNotice retryHref="/admin" message={messages.errors.POINTS_UNAVAILABLE} />
      ) : (
        <>
          <ul aria-label={messages.admin.statsLabel} className="grid grid-cols-2 gap-2">
            {[
              {
                value: count("open"),
                label: messages.admin.stats.open,
                href: "/admin?etat=open",
              },
              {
                value: count("todo"),
                label: messages.admin.stats.todo,
                href: "/admin?etat=todo",
              },
              {
                value: count("entered"),
                label: messages.admin.stats.entered,
                href: "/admin?etat=entered",
              },
              {
                value: count("scored"),
                label: messages.admin.stats.scored,
                href: "/admin?etat=scored",
              },
            ].map((tile) => (
              <li key={tile.label}>
                <Link
                  href={tile.href}
                  className="block min-h-20 rounded-card border border-border bg-card p-3"
                >
                  <span className="block font-mono text-3xl font-bold tabular-nums">
                    {tile.value}
                  </span>
                  <span className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {tile.label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <nav
            aria-label={messages.admin.filters}
            className="-mx-4 flex gap-2 overflow-x-auto px-4"
          >
            {STATES.map((state) => (
              <Link
                key={state}
                href={`/admin?etat=${state}`}
                aria-current={state === wanted ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 font-semibold",
                  state === wanted
                    ? "bg-brand text-brand-foreground dark:bg-secondary dark:text-secondary-foreground"
                    : "border border-border bg-background text-foreground",
                )}
              >
                {messages.admin.filter[state](count(state))}
              </Link>
            ))}
          </nav>
          {oddsMissing && (
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-bold">{messages.admin.oddsMissing}</span>
              <Link
                href="/admin?etat=open"
                className="inline-flex min-h-11 items-center text-sm font-semibold text-brand dark:text-secondary"
              >
                {messages.admin.allOpen}
              </Link>
            </p>
          )}
          {wanted === "todo" ? (
            evenings.length === 0 ? (
              <p className="rounded-card bg-muted p-4">{messages.admin.allDone}</p>
            ) : (
              evenings.map((evening) => (
                <section
                  key={evening.day}
                  aria-labelledby={`soiree-${evening.day}`}
                  className="flex flex-col gap-2"
                >
                  <h2
                    id={`soiree-${evening.day}`}
                    className="text-xs font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    {messages.admin.evening(day.format(new Date(`${evening.day}T12:00:00Z`)))}
                  </h2>
                  <ul className="flex flex-col gap-2">
                    {evening.events.map((event) => (
                      <li key={event.id}>
                        <EventLine
                          event={event}
                          when={`${event.competitionName} · ${hour.format(new Date(event.startsAt))}`}
                          state="todo"
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )
          ) : shown.length === 0 ? (
            <p className="rounded-card bg-muted p-4">{messages.admin.empty}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((event) => (
                <li key={event.id}>
                  <EventLine
                    event={event}
                    when={time.format(new Date(event.startsAt))}
                    state={stateOf(event)}
                  />
                </li>
              ))}
            </ul>
          )}
          <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
            {messages.admin.lockedOnly}
          </p>
        </>
      )}
    </AdminShell>
  );
}
