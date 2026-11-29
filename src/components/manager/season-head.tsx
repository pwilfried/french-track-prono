import Link from "next/link";

import type {
  HeadAfter,
  HeadCalendarDay,
  HeadMatchday,
  HeadMercato,
  HeadResult,
  HeadStandings,
  HeadTeam,
  SeasonHead,
} from "@/application/manager-season-head";
import { messages } from "@/app/messages.fr";
import { CountdownBadge } from "@/components/countdown/countdown-badge";
import { Bib } from "@/components/profile/bib";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { eyebrow, soft } from "./manager-home";

const text = messages.seasonHead;
const sectionTitle = "text-xs font-bold uppercase tracking-wide text-muted-foreground";
const nightCard = "flex flex-col gap-3.5 rounded-card bg-nuit p-4 text-white ring-1 ring-white/10";

/** The stages whose head this file draws; the others keep « Ma saison » (#1170). */
export const HEAD_STAGES = ["before_first", "before_matchday", "after_matchday"] as const;

const duelHref = (leagueId: string, r: { round: number; homeId: string }) =>
  `/manager/${leagueId}/confrontation/${r.round}/${r.homeId}`;

/**
 * The head of the « Saison » tab (#1169): before matchday 1, the next matchday, the team in brief,
 * the calendar and the mercato summed up; before a matchday, the next one and the last result;
 * after a matchday, its verdict then the next one. The mini standings once a matchday is computed.
 */
export function SeasonHeadBlocks({
  leagueId,
  head,
  now,
}: {
  leagueId: string;
  head: SeasonHead;
  /** Fixed time for the countdown (stories, tests); it ticks without. */
  now?: Date;
}) {
  const { stage, next, previous, after, standings, calendar, team, mercato } = head;
  return (
    <div className="flex flex-col gap-5">
      {stage === "after_matchday" && after && (
        <AfterMatchdayCard
          leagueId={leagueId}
          after={after}
          competitionName={calendar.find((d) => d.round === after.round)?.competitionName ?? null}
        />
      )}
      {next && <NextMatchdayCard leagueId={leagueId} next={next} now={now} />}
      {stage === "before_matchday" && previous && (
        <PreviousResultLink leagueId={leagueId} previous={previous} />
      )}
      {standings && <MiniStandings leagueId={leagueId} standings={standings} />}
      {team && <TeamBrief team={team} />}
      {calendar.length > 0 && <SeasonCalendar calendar={calendar} />}
      {mercato && <MercatoRecap leagueId={leagueId} mercato={mercato} />}
    </div>
  );
}

/** « Journée 3 · Meeting de Paris »: the lock, the opponent, the lineup and its button. */
export function NextMatchdayCard({
  leagueId,
  next,
  now,
}: {
  leagueId: string;
  next: HeadMatchday;
  now?: Date;
}) {
  const id = `matchday-${next.round}`;
  const lineup = next.lineup;
  return (
    <section aria-labelledby={id} className={nightCard}>
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="break-words font-display text-xl font-extrabold leading-tight">
          {next.bonus
            ? text.bonusMatchday(next.round, next.competitionName)
            : text.matchday(next.round, next.competitionName)}
        </h2>
        <p className={`text-sm first-letter:uppercase ${soft}`}>{text.date(next.startsOn)}</p>
      </div>
      <div>
        <CountdownBadge lockAt={next.lockAt} now={now} />
      </div>
      {next.opponent ? (
        <p
          aria-label={text.duelLabel(next.opponent.pseudo, next.home ?? true)}
          className="flex flex-wrap items-center gap-2 font-semibold"
        >
          <span>{text.you}</span>
          <span className={`text-sm ${soft}`}>{text.vs}</span>
          <Bib bib={next.opponent.bib} />
          <span className="min-w-0 break-words">{next.opponent.pseudo}</span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold">
            {text.venue(next.home ?? true)}
          </span>
        </p>
      ) : (
        <p className={`text-sm ${soft}`}>{text.bonusText}</p>
      )}
      <p
        className={cn(
          "self-start rounded-full px-2.5 py-0.5 text-sm font-bold",
          lineup.state === "validated" ? "bg-success text-nuit" : "bg-white/10",
        )}
      >
        {lineup.state === "carried"
          ? text.lineup.carried(lineup.fromRound)
          : text.lineup[lineup.state]}
      </p>
      <Link
        href={`/manager/${leagueId}/alignement/${next.slug}`}
        className={cn(buttonVariants(), "w-full whitespace-normal px-4 py-2 text-center")}
      >
        {lineup.state === "validated" ? text.lineupEdit : text.lineupDo}
      </Link>
    </section>
  );
}

/** One line under the next matchday: the last result, which leads to the head-to-head. */
export function PreviousResultLink({
  leagueId,
  previous,
}: {
  leagueId: string;
  previous: HeadResult;
}) {
  const { round, outcome, opponent, myScore, theirScore } = previous;
  return (
    <Link
      href={duelHref(leagueId, previous)}
      aria-label={text.previousLabel(round, outcome, opponent.pseudo, myScore, theirScore)}
      className="flex min-h-12 items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2"
    >
      <span className="text-sm font-bold text-muted-foreground">{text.previousRound(round)}</span>
      <OutcomeLetter outcome={outcome} />
      <span className="min-w-0 flex-1 break-words font-semibold">{opponent.pseudo}</span>
      <span className="font-mono font-extrabold tabular-nums">
        {text.score(myScore, theirScore)}
      </span>
      <span aria-hidden="true" className="text-muted-foreground">
        ›
      </span>
    </Link>
  );
}

function OutcomeLetter({ outcome }: { outcome: HeadResult["outcome"] }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 flex-none items-center justify-center rounded-full text-xs font-extrabold",
        outcome === "win" && "bg-success text-nuit",
        outcome === "draw" && "bg-muted text-foreground ring-1 ring-border",
        outcome === "loss" && "bg-countdown-locked text-countdown-locked-foreground",
      )}
    >
      {text.outcomeLetter[outcome]}
    </span>
  );
}

/** « Après la journée »: the verdict, the score, the points won, the new place, top and flop. */
export function AfterMatchdayCard({
  leagueId,
  after,
  competitionName,
}: {
  leagueId: string;
  after: HeadAfter;
  competitionName: string | null;
}) {
  const id = `after-${after.round}`;
  return (
    <section aria-labelledby={id} className={nightCard}>
      <h2 id={id} className={eyebrow}>
        {text.afterTitle(after.round, competitionName)}
      </h2>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-display text-3xl font-extrabold leading-none">
          {text.outcome[after.outcome]}
        </span>
        {after.rout && (
          <span className="rounded-full bg-primary px-2.5 py-0.5 text-sm font-extrabold text-primary-foreground">
            {text.rout}
          </span>
        )}
      </p>
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        <span className="font-mono text-2xl font-extrabold tabular-nums">
          {text.score(after.myScore, after.theirScore)}
        </span>
        <span className={`text-sm ${soft}`}>{text.vs}</span>
        <Bib bib={after.opponent.bib} />
        <span className="min-w-0 break-words">{after.opponent.pseudo}</span>
      </p>
      <dl className="flex flex-col gap-2">
        <div className="rounded-2xl bg-white/10 px-3 py-2">
          <dt className={eyebrow}>{text.standingsTitle}</dt>
          <dd className="font-display text-lg font-extrabold">
            {messages.managerLeagueCard.place(after.rank)}{" "}
            {after.move !== 0 && (
              <>
                <span aria-hidden="true" className={after.move > 0 ? "text-success" : soft}>
                  {text.move(after.move)}
                </span>
                <span className="sr-only">{text.moveLabel(after.move)}</span>
              </>
            )}
          </dd>
          <dd className={`text-xs ${soft}`}>{text.championshipPoints(after.points)}</dd>
        </div>
        {after.top && (
          <div className="flex flex-col gap-1 rounded-2xl bg-white/10 px-3 py-2 text-sm">
            <AthleteLine label={text.top} athlete={after.top} />
            {after.flop && <AthleteLine label={text.flop} athlete={after.flop} />}
          </div>
        )}
      </dl>
      <Link
        href={duelHref(leagueId, after)}
        className={cn(buttonVariants({ variant: "muted" }), "w-full")}
      >
        {text.toDuel}
      </Link>
    </section>
  );
}

function AthleteLine({
  label,
  athlete,
}: {
  label: string;
  athlete: { name: string; points: number };
}) {
  return (
    <>
      <dt className={eyebrow}>{label}</dt>
      <dd className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 break-words font-semibold">{athlete.name}</span>
        <span className="whitespace-nowrap font-bold tabular-nums">
          {text.athletePoints(athlete.points)}
        </span>
      </dd>
    </>
  );
}

/** The top 3, the player's line (and the one just ahead out of the top 3), the gap, « Tout voir ». */
export function MiniStandings({
  leagueId,
  standings,
}: {
  leagueId: string;
  standings: HeadStandings;
}) {
  const { rows, gap } = standings;
  return (
    <section aria-labelledby="mini-standings" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="mini-standings" className={sectionTitle}>
          {text.standingsTitle}
        </h2>
        <Link
          href={`/manager/${leagueId}/classement`}
          className="inline-flex min-h-11 items-center text-sm font-bold text-accent-text underline-offset-4 hover:underline"
        >
          {text.seeAll}
        </Link>
      </div>
      <ol aria-labelledby="mini-standings" className="flex flex-col gap-1.5">
        {rows.map((r, i) => (
          <li
            key={r.participant.userId}
            aria-current={r.mine ? "true" : undefined}
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-2xl border px-3.5",
              r.mine ? "border-primary bg-primary-soft text-primary-ink" : "border-border bg-card",
              // A gap before the lines out of the top 3.
              i === 3 && "mt-2",
            )}
          >
            <span className="w-7 flex-none font-mono font-extrabold tabular-nums">{r.rank}</span>
            <Bib bib={r.participant.bib} />
            <span className="min-w-0 flex-1 break-words font-semibold">
              {r.participant.pseudo}
              {r.mine && <span className="sr-only"> ({messages.managerChampionship.me})</span>}
            </span>
            <span className="whitespace-nowrap">
              <span className="font-mono font-bold tabular-nums">{r.points}</span>{" "}
              <span className="text-sm">{text.pointsUnit(r.points)}</span>
            </span>
          </li>
        ))}
      </ol>
      {gap && (
        <p className="text-sm text-muted-foreground">
          {gap.kind === "tie"
            ? text.gap.tie(gap.other.pseudo, gap.by)
            : text.gap[gap.kind](gap.points, gap.other.pseudo)}
        </p>
      )}
    </section>
  );
}

/** « Mon équipe en bref »: the athletes, those entered family by family, a family with none. */
export function TeamBrief({ team }: { team: HeadTeam }) {
  const none = team.families.filter((f) => f.entered === 0);
  return (
    <section aria-labelledby="team-brief" className="flex flex-col gap-2">
      <h2 id="team-brief" className={sectionTitle}>
        {text.teamTitle}
      </h2>
      <div className="flex flex-col gap-3 rounded-card bg-muted p-4">
        <p className="font-display text-lg font-extrabold">{text.teamSize(team.size)}</p>
        <p className="break-words text-sm font-semibold text-muted-foreground">
          {text.enteredIn(team.competitionName)}
        </p>
        <dl className="grid grid-cols-2 gap-2">
          {team.families.map((f) => (
            <div
              key={f.family}
              className="flex flex-col rounded-2xl border border-border bg-card px-3 py-2"
            >
              <dt className="text-xs font-bold text-muted-foreground">
                {messages.catalogue.families[f.family]}
              </dt>
              <dd className="text-lg font-extrabold tabular-nums">
                {text.entered(f.entered, f.athletes)}
              </dd>
            </div>
          ))}
        </dl>
        {none.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {none.map((f) => (
              <li
                key={f.family}
                className="break-words rounded-2xl bg-countdown-soon px-3 py-2 text-sm font-bold text-countdown-soon-foreground"
              >
                {text.nobodyEntered[f.family](team.competitionName)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Every matchday: competition, date, opponent and venue, bonus ones marked. */
export function SeasonCalendar({ calendar }: { calendar: HeadCalendarDay[] }) {
  return (
    <section aria-labelledby="season-calendar" className="flex flex-col gap-2">
      <h2 id="season-calendar" className={sectionTitle}>
        {text.calendarTitle}
      </h2>
      <ol aria-labelledby="season-calendar" className="flex flex-col gap-1.5">
        {calendar.map((d) => {
          const state = text.calendarState[d.state];
          return (
            <li
              key={d.round}
              aria-current={d.state === "next" ? "step" : undefined}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-2xl border px-3.5 py-2",
                d.state === "next"
                  ? "border-primary bg-primary-soft text-primary-ink"
                  : "border-border bg-card",
                (d.state === "played" || d.state === "not_played") && "text-muted-foreground",
              )}
            >
              <span className="w-8 flex-none font-extrabold tabular-nums">
                {text.calendarRound(d.round)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words font-semibold">
                  {d.competitionName ?? text.noCompetition}
                  {d.startsOn && (
                    <span className="font-normal"> · {text.shortDate(d.startsOn)}</span>
                  )}
                </span>
                <span className="break-words text-sm">
                  {d.bonus
                    ? text.bonusTag
                    : d.opponent && text.calendarAgainst(d.opponent.pseudo, d.home ?? true)}
                </span>
              </span>
              {(d.bonus || state) && (
                <span className="flex flex-none flex-col items-end gap-1">
                  {d.bonus && (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold text-secondary-foreground">
                      {text.bonusTag}
                    </span>
                  )}
                  {state && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-foreground">
                      {state}
                    </span>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** « Bilan du mercato »: the biggest buy, the budget spent, « Revoir le mercato » (#1089). */
export function MercatoRecap({ leagueId, mercato }: { leagueId: string; mercato: HeadMercato }) {
  return (
    <section aria-labelledby="mercato-recap" className="flex flex-col gap-2">
      <h2 id="mercato-recap" className={sectionTitle}>
        {text.mercatoTitle}
      </h2>
      <div className="flex flex-col gap-3 rounded-card bg-muted p-4">
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <dt className="text-muted-foreground">{text.biggest}</dt>
            <dd className="min-w-0 break-words font-semibold">
              {mercato.biggest
                ? text.biggestValue(mercato.biggest.name, mercato.biggest.paid)
                : text.noBuy}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <dt className="text-muted-foreground">{text.spent}</dt>
            <dd className="font-semibold">{text.spentValue(mercato.spent, mercato.budget)}</dd>
          </div>
        </dl>
        <Link
          href={`/manager/${leagueId}/mercato`}
          className={cn(buttonVariants({ variant: "muted" }), "w-full")}
        >
          {messages.mercatoReview.title}
        </Link>
      </div>
    </section>
  );
}
