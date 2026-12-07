import Link from "next/link";

import type { AdminTodo } from "@/application/admin-todo";
import type { CompetitionReadiness } from "@/application/competition-readiness";
import type { AdminAction } from "@/application/list-admin-actions";
import type { GamePulse } from "@/domain/admin-dashboard";
import { TIME_ZONE } from "@/domain/competition";
import { cn } from "@/lib/utils";

import { messages } from "../../messages.fr";

const text = messages.adminDashboard;

function Tile({
  href,
  count,
  label,
  hint,
  strong = false,
}: {
  href: string;
  count: number | null;
  label: string;
  hint: string;
  strong?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-28 flex-col gap-1 rounded-2xl p-4",
        strong
          ? "bg-brand-ink text-brand-foreground dark:bg-brand"
          : "border border-border bg-card text-foreground",
      )}
    >
      <span
        className={cn(
          "font-mono text-3xl font-bold",
          strong ? "text-secondary" : count ? "text-accent-text" : "text-muted-foreground",
        )}
      >
        {count ?? text.unavailable}
      </span>
      <span className="font-bold">{label}</span>
      <span className={cn("text-xs", strong ? "opacity-80" : "text-muted-foreground")}>{hint}</span>
    </Link>
  );
}

function Gauge({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex justify-between text-sm">
        <span>{label}</span>
        <strong className="font-mono">{text.of(done, total)}</strong>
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
      <span className="font-mono text-2xl font-bold">{value}</span>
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

/** The blocks of the back-office home (#379); a block that could not be read is left out. */
export function DashboardView({
  competition,
  daysLeft,
  todo,
  readiness,
  pulse,
  recent,
}: {
  competition: { slug: string; name: string; city: string | null };
  daysLeft: number;
  todo: AdminTodo | null;
  readiness: CompetitionReadiness | null;
  pulse: GamePulse | null;
  recent: AdminAction[];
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
      <Link
        href="/admin/competitions/nouvelle"
        className="inline-flex min-h-11 items-center self-start rounded-full bg-primary px-4 font-bold text-primary-foreground"
      >
        {text.newCompetition}
      </Link>

      <section aria-labelledby="dash-todo" className="flex flex-col gap-3">
        <h2
          id="dash-todo"
          className="text-xs font-bold uppercase tracking-wide text-muted-foreground"
        >
          {text.todo}
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Tile
            href="/admin?etat=todo"
            count={todo?.results ?? null}
            label={text.tiles.results}
            hint={text.tileHint.results}
            strong
          />
          <Tile
            href="/admin?etat=open&cotes=manquantes"
            count={readiness?.openWithoutOdds ?? null}
            label={text.tiles.odds}
            hint={text.tileHint.odds}
          />
          <Tile
            href={
              readiness?.challengesToSet[0]
                ? `/admin/${readiness.challengesToSet[0]}/frenchtrack`
                : `/admin/competitions/${competition.slug}?defi=sans`
            }
            count={readiness?.challengesToSet.length ?? null}
            label={text.tiles.challenges}
            hint={text.tileHint.challenges}
          />
          <Tile
            href="/admin/clubs"
            count={todo?.clubs ?? null}
            label={text.tiles.clubs}
            hint={text.tileHint.clubs}
          />
          <Tile
            href="/admin/ligues"
            count={todo?.leagues ?? null}
            label={text.tiles.leagues}
            hint={text.tileHint.leagues}
          />
          <Tile
            href="/admin/idees?statut=received"
            count={todo?.ideas ?? null}
            label={text.tiles.ideas}
            hint={text.tileHint.ideas}
          />
        </div>
      </section>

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
            <span className="rounded-full bg-secondary px-2.5 py-0.5 font-mono text-sm font-bold text-secondary-foreground">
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
                <time dateTime={action.at} className="w-28 font-mono text-xs text-muted-foreground">
                  {time.format(new Date(action.at))}
                </time>
                <span className="flex-1 font-semibold">
                  {messages.adminLog.kind[action.kind]}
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
