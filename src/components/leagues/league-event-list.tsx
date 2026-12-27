import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { SECTION_TITLE } from "@/components/game/section-title";
import { ChipStatus } from "@/components/ui/chip-status";
import type { DisciplineFamily } from "@/domain/discipline";
import type { Cancellation } from "@/domain/event-cancellation";
import { animalOrHare } from "@/domain/band";

const text = messages.leagues;

export type LeagueEventItem = {
  id: string;
  slug: string;
  /** « 100 m hommes ». */
  name: string;
  /** Its competition and the family of its discipline (the « Pronos » tab, #1447). */
  competitionSlug?: string;
  family?: DisciplineFamily | null;
  /** ISO 8601. */
  startsAt: string;
  /** ISO 8601: predictions close then. */
  lockAt?: string;
  counts: boolean;
  /** Where it stands (#1155): result published, cancelled (#2302), predictions closed, or to come. */
  phase?: "finished" | "cancelled" | "locked" | "upcoming";
  cancellation?: Cancellation | null;
  /** The winner of the final, once its result is published. */
  winner?: string | null;
};

/**
 * The finals of a league limited to families. In the league (#1871) it is a summary: three
 * counters, the next final that counts and a button to the « Pronos » tab; the events of other
 * families are not listed, one sentence counts them. In the preview of « Ajouter une famille »,
 * each event tells whether it would count (« Compte ») or not (« Ne compte pas »).
 */
export function LeagueEventList({
  events,
  variant = "league",
  title,
  pronosHref,
  leagueId,
  predictedIds = [],
  toPlay,
  closed = false,
}: {
  events: LeagueEventItem[];
  variant?: "league" | "preview";
  title: string;
  /** The « Pronos » tab of the league. */
  pronosHref?: string;
  /** The league the card is seen from: the next final opens with it as the league to count in. */
  leagueId?: string;
  /** The events I already placed a podium on. */
  predictedIds?: string[];
  /** « À jouer » of the « Pronos » badge (`toPlayCount`): the card shows that number, not its own. */
  toPlay?: number;
  /** A closed league counts nothing any more: no final is proposed. */
  closed?: boolean;
}) {
  if (variant === "league") {
    return (
      <LeagueEventsSummary
        events={events}
        title={title}
        pronosHref={pronosHref}
        leagueId={leagueId}
        predictedIds={predictedIds}
        toPlay={toPlay}
        closed={closed}
      />
    );
  }
  return (
    <section aria-labelledby="league-events-preview" className="flex flex-col gap-2">
      <h2 id="league-events-preview" className={SECTION_TITLE}>
        {title}
      </h2>
      {events.length === 0 ? (
        <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
          {text.previewEmpty}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/epreuves/${e.slug}`}
                  className="flex min-h-13 items-center gap-3 rounded-2xl border border-game-edge bg-game-card px-3.5 py-2 text-game-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{e.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {text.eventDay(e.startsAt)}
                    </span>
                  </span>
                  <ChipStatus tone={e.counts ? "ok" : "neutral"}>
                    {e.counts ? text.previewCounts : text.previewNotCounted}
                  </ChipStatus>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{text.previewNote}</p>
        </>
      )}
    </section>
  );
}

function LeagueEventsSummary({
  events,
  title,
  pronosHref,
  leagueId,
  predictedIds,
  toPlay,
  closed,
}: {
  events: LeagueEventItem[];
  title: string;
  pronosHref?: string;
  leagueId?: string;
  predictedIds: string[];
  toPlay?: number;
  closed: boolean;
}) {
  if (events.length === 0) {
    return (
      <section aria-labelledby="league-events-league" className="flex flex-col gap-2">
        <h2
          id="league-events-league"
          className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
        >
          {title}
        </h2>
        <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
          {text.eventsEmpty}
        </p>
      </section>
    );
  }
  const s = text.summary;
  const counting = events.filter((e) => e.counts);
  const upcoming = counting
    .filter((e) => e.phase === "upcoming")
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const predicted = new Set(predictedIds);
  const counters = [
    {
      label: s.toPlay,
      n: closed ? 0 : (toPlay ?? upcoming.filter((e) => !predicted.has(e.id)).length),
    },
    { label: s.upcoming, n: closed ? 0 : upcoming.length },
    {
      label: s.finished,
      n: counting.filter((e) => e.phase === "finished" || e.phase === "cancelled").length,
    },
  ];
  const next = closed ? undefined : upcoming[0];
  const outside = events.length - counting.length;
  return (
    <section
      aria-labelledby="league-events-league"
      className="flex flex-col gap-3 rounded-card border border-game-edge bg-game-card p-4 text-game-ink"
    >
      <h2
        id="league-events-league"
        className="font-game text-2xl leading-none font-black uppercase"
      >
        {title}
      </h2>
      <ul aria-label={s.counters} className="grid grid-cols-3 gap-2">
        {counters.map((c) => (
          <li key={c.label} className="min-w-0 rounded-xl bg-muted px-3 py-2">
            <span className="block font-game text-3xl leading-none font-black">{c.n}</span>
            <span className="block text-xs text-muted-foreground">{c.label}</span>
          </li>
        ))}
      </ul>
      {next && (
        <Link
          href={`/epreuves/${next.slug}${leagueId ? `?ligue=${leagueId}` : ""}`}
          className="flex min-h-13 items-center gap-3 border-t border-game-edge pt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Animal kind={animalOrHare(next.family ?? null)} className="size-10 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold">{s.next}</span>
            <span className="block break-words font-semibold">{next.name}</span>
            <span className="block text-xs text-muted-foreground">
              {text.eventDayTime(next.startsAt)}
            </span>
          </span>
          <span className="shrink-0 text-sm font-bold">
            {predicted.has(next.id) ? s.posed : s.play}
          </span>
        </Link>
      )}
      {pronosHref && (
        <Link
          href={pronosHref}
          className="grid min-h-11 place-items-center rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {s.seePronos}
        </Link>
      )}
      {outside > 0 && <p className="text-sm text-muted-foreground">{s.outside(outside)}</p>}
    </section>
  );
}
