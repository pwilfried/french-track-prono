import Link from "next/link";
import { SECTION_TITLE } from "@/components/game/section-title";
import { Cup, Info } from "@/components/game/icons";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";

import type {
  HeadAfter,
  HeadCalendarDay,
  HeadEnd,
  HeadLive,
  HeadMatchday,
  HeadMercato,
  HeadResult,
  HeadStandings,
  HeadTeam,
  SeasonHead,
} from "@/application/manager-season-head";
import { StandingsTable } from "@/app/manager/standings-table";
import { messages } from "@/app/messages.fr";
import { CountdownBadge } from "@/components/countdown/countdown-badge";
import { PlayerHead } from "@/components/game/player-head";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { eyebrow, soft } from "./manager-home";
import { playerName } from "./player-name";
import { RefreshButton } from "./refresh-button";

const text = messages.seasonHead;
const sectionTitle = SECTION_TITLE;
const nightCard =
  "flex flex-col gap-3.5 rounded-card bg-game-card p-4 text-game-ink ring-1 ring-game-line";

/** The stages whose head this file draws; the mercato keeps « Ma saison ». */
export const HEAD_STAGES = [
  "before_first",
  "before_matchday",
  "after_matchday",
  "live",
  "bonus",
  "over",
] as const;

const duelHref = (leagueId: string, r: { round: number; homeId: string }) =>
  `/manager/${leagueId}/confrontation/${r.round}/${r.homeId}`;

/**
 * The head of the « Saison » tab (#1169): before matchday 1, the next matchday, the team in brief,
 * the calendar and the mercato summed up; before a matchday, the next one and the last result;
 * after a matchday, its verdict then the next one. The mini standings once a matchday is computed.
 * Live, the matchday as it goes; on a bonus matchday, its card and those entered; at the end of the
 * season, the champion, the final standings and the player's season (#1170).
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
  const { stage, next, previous, after, standings, calendar, team, mercato, live, end } = head;
  if (stage === "over" && end) return <SeasonEndBlocks leagueId={leagueId} end={end} />;
  return (
    <div className="flex flex-col gap-5">
      {live && <LiveMatchdayCard leagueId={leagueId} live={live} />}
      {stage === "after_matchday" && after && (
        <AfterMatchdayCard
          leagueId={leagueId}
          after={after}
          competitionName={calendar.find((d) => d.round === after.round)?.competitionName ?? null}
        />
      )}
      {next && <NextMatchdayCard leagueId={leagueId} next={next} now={now} />}
      {(stage === "before_matchday" || stage === "bonus") && previous && (
        <PreviousResultLink leagueId={leagueId} previous={previous} />
      )}
      {standings && <MiniStandings leagueId={leagueId} standings={standings} />}
      {team && <TeamBrief team={team} />}
      {calendar.length > 0 && <SeasonCalendar calendar={calendar} />}
      {mercato && <MercatoRecap leagueId={leagueId} mercato={mercato} />}
    </div>
  );
}

/** « Journée 3, Meeting de Paris »: the lock, the opponent, the lineup and its button. */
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
        <MatchdayTitle id={id} head={next} />
        <p className={`text-sm first-letter:uppercase ${soft}`}>{text.date(next.startsOn)}</p>
      </div>
      <div>
        <CountdownBadge lockAt={next.lockAt} now={now} />
      </div>
      {next.opponent ? (
        <p
          aria-label={text.duelLabel(playerName(next.opponent), next.home ?? true)}
          className="flex flex-wrap items-center gap-2 font-semibold"
        >
          <span>{text.you}</span>
          <span className={`text-sm ${soft}`}>{text.vs}</span>
          <PlayerHead outfit={next.opponent.outfit} />
          <span className="min-w-0 break-words">{playerName(next.opponent)}</span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold">
            {text.venue(next.home ?? true)}
          </span>
        </p>
      ) : (
        <p className={`text-sm ${soft}`}>{text.bonusText}</p>
      )}
      <p
        className={cn(
          "self-start rounded-full px-2.5 py-0.5 text-sm font-bold ring-1",
          lineup.state === "validated"
            ? "text-game-win-text ring-game-win-text"
            : "text-game-alert-text ring-game-alert-text",
        )}
      >
        {lineup.state === "carried"
          ? text.lineup.carried(lineup.fromRound)
          : text.lineup[lineup.state]}
      </p>
      <Link
        href={`/manager/${leagueId}/alignement/${next.slug}`}
        className={cn(GAME_ACTION_BUTTON, "py-2 text-center whitespace-normal")}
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
      aria-label={text.previousLabel(round, outcome, playerName(opponent), myScore, theirScore)}
      className="flex min-h-12 items-center gap-3 rounded-2xl bg-game-card px-3.5 py-2 ring-1 ring-game-line"
    >
      <span className="text-sm font-bold text-muted-foreground">{text.previousRound(round)}</span>
      <OutcomeLetter outcome={outcome} />
      <span className="min-w-0 flex-1 break-words font-semibold">{playerName(opponent)}</span>
      <span className="font-game font-black tabular-nums">{text.score(myScore, theirScore)}</span>
      <span aria-hidden="true" className="text-muted-foreground">
        ›
      </span>
    </Link>
  );
}

function MatchdayTitle({
  id,
  head,
}: {
  id: string;
  head: { round: number; competitionName: string; bonus: boolean };
}) {
  return (
    <h2 id={id} className="break-words font-game text-xl font-black uppercase leading-tight">
      {head.bonus
        ? text.bonusMatchday(head.round, head.competitionName)
        : text.matchday(head.round, head.competitionName)}
    </h2>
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
        <span className="font-game text-3xl font-black leading-none">
          {text.outcome[after.outcome]}
        </span>
        {after.rout && (
          <span className="rounded-full bg-primary px-2.5 py-0.5 text-sm font-extrabold text-primary-foreground">
            {text.rout}
          </span>
        )}
      </p>
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        <span className="font-game text-2xl font-black tabular-nums">
          {text.score(after.myScore, after.theirScore)}
        </span>
        <span className={`text-sm ${soft}`}>{text.vs}</span>
        <PlayerHead outfit={after.opponent.outfit} />
        <span className="min-w-0 break-words">{playerName(after.opponent)}</span>
      </p>
      <dl className="flex flex-col gap-2">
        <div className="rounded-2xl bg-white/10 px-3 py-2">
          <dt className={eyebrow}>{text.standingsTitle}</dt>
          <dd className="font-game text-lg font-black">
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
          className="inline-flex min-h-11 items-center text-sm font-bold text-game-gold-text underline-offset-4 hover:underline"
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
              "flex min-h-12 items-center gap-3 rounded-2xl px-3.5 ring-1",
              r.mine
                ? "bg-game-night text-game-lane ring-game-gold"
                : "bg-game-card text-game-ink ring-game-line",
              // A gap before the lines out of the top 3.
              i === 3 && "mt-2",
            )}
          >
            <span
              className={cn(
                "w-7 flex-none font-game text-xl font-black tabular-nums",
                r.rank === 1 && "text-game-medal-gold-ink",
                r.rank === 2 && "text-game-medal-silver-ink",
                r.rank === 3 && "text-game-medal-bronze-ink",
              )}
            >
              {r.rank}
            </span>
            <PlayerHead outfit={r.participant.outfit} mine={r.mine} />
            <span className="min-w-0 flex-1 break-words font-semibold">
              {playerName(r.participant)}
              {r.mine && <span className="sr-only"> ({messages.managerChampionship.me})</span>}
            </span>
            <span className="whitespace-nowrap">
              <span className="font-game text-lg font-extrabold text-game-gold-text tabular-nums">
                {r.points}
              </span>{" "}
              <span className="text-sm">{text.pointsUnit(r.points)}</span>
            </span>
          </li>
        ))}
      </ol>
      {gap && (
        <p className="text-sm text-muted-foreground">
          {gap.kind === "tie"
            ? text.gap.tie(playerName(gap.other), gap.by)
            : text.gap[gap.kind](gap.points, playerName(gap.other))}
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
      <div className="flex flex-col gap-3 rounded-card bg-game-card p-4 ring-1 ring-game-line">
        <p className="font-game text-lg font-black">{text.teamSize(team.size)}</p>
        <p className="break-words text-sm font-semibold text-game-ink-soft">
          {text.enteredIn(team.competitionName)}
        </p>
        <dl className="grid grid-cols-2 gap-2">
          {team.families.map((f) => (
            <div key={f.family} className="flex flex-col rounded-2xl bg-game-tile px-3 py-2">
              <dt className="text-xs font-bold text-game-ink-soft">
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
                className="flex items-start gap-2 break-words rounded-2xl px-3 py-2 text-sm font-bold text-game-alert-text ring-1 ring-game-alert-text"
              >
                <Info className="mt-0.5 flex-none text-base" />
                <span className="min-w-0">
                  {text.nobodyEntered[f.family](team.competitionName)}
                </span>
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
      <ol
        aria-labelledby="season-calendar"
        className="relative flex flex-col gap-1.5 before:absolute before:top-3 before:bottom-3 before:left-[1.1rem] before:w-0.5 before:bg-game-line"
      >
        {calendar.map((d) => {
          const state = text.calendarState[d.state];
          return (
            <li
              key={d.round}
              aria-current={d.state === "next" ? "step" : undefined}
              className={cn(
                "relative flex min-h-12 items-center gap-3 rounded-2xl px-3.5 py-2 ring-1",
                d.state === "next"
                  ? "bg-game-card text-game-ink ring-2 ring-game-action"
                  : "bg-game-card text-game-ink ring-game-line",
                (d.state === "played" || d.state === "not_played") && "text-game-ink-soft",
              )}
            >
              <span
                className={cn(
                  "w-8 flex-none font-game text-lg font-black tabular-nums",
                  d.state === "next" && "text-game-action",
                )}
              >
                {text.calendarRound(d.round)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words font-semibold">
                  {d.competitionName ?? text.noCompetition}
                  {d.startsOn && (
                    <span className="font-normal">, {text.shortDate(d.startsOn)}</span>
                  )}
                </span>
                <span className="break-words text-sm">
                  {d.bonus
                    ? text.bonusTag
                    : d.opponent && text.calendarAgainst(playerName(d.opponent), d.home ?? true)}
                </span>
              </span>
              {(d.bonus || state) && (
                <span className="flex flex-none flex-col items-end gap-1">
                  {d.bonus && (
                    <span className="rounded-full px-2 py-0.5 text-xs font-bold text-game-gold-text ring-1 ring-game-gold-stroke">
                      {text.bonusTag}
                    </span>
                  )}
                  {state && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-bold",
                        d.state === "next"
                          ? "bg-game-action text-white"
                          : "text-game-ink-soft ring-1 ring-game-edge-strong",
                      )}
                    >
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
      <div className="flex flex-col gap-3 rounded-card bg-game-card p-4 ring-1 ring-game-line">
        <dl className="grid grid-cols-2 gap-2">
          <div className="flex min-w-0 flex-col rounded-2xl bg-game-tile px-3 py-2">
            <dt className="text-xs font-bold text-game-ink-soft">{text.biggest}</dt>
            <dd className="min-w-0 break-words text-sm font-extrabold">
              {mercato.biggest
                ? text.biggestValue(mercato.biggest.name, mercato.biggest.paid)
                : text.noBuy}
            </dd>
          </div>
          <div className="flex min-w-0 flex-col rounded-2xl bg-game-tile px-3 py-2">
            <dt className="text-xs font-bold text-game-ink-soft">{text.spent}</dt>
            <dd className="text-sm font-extrabold">
              {text.spentValue(mercato.spent, mercato.budget)}
            </dd>
          </div>
        </dl>
        <Link
          href={`/manager/${leagueId}/mercato`}
          className={cn(GAME_OUTLINE_BUTTON, "text-center")}
        >
          {messages.mercatoReview.title}
        </Link>
      </div>
    </section>
  );
}

/**
 * « En direct » (#1170): the head-to-head score, the finals with their result and « Actualiser »
 * (no automatic update), each starter with their event, mark, place and points or « à venir ».
 */
export function LiveMatchdayCard({ leagueId, live }: { leagueId: string; live: HeadLive }) {
  const id = `live-${live.round}`;
  const sheetHref =
    live.opponent && live.homeId
      ? duelHref(leagueId, { round: live.round, homeId: live.homeId })
      : `/manager/${leagueId}/points/${live.slug}`;
  const { done, total } = live.events;
  return (
    <section aria-labelledby={id} className={nightCard}>
      <div className="flex flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-countdown-locked px-2.5 py-0.5 text-xs font-extrabold text-countdown-locked-foreground">
          <span
            aria-hidden="true"
            className="size-2 rounded-full bg-current motion-safe:animate-pulse"
          />
          {text.liveBadge}
        </span>
        <MatchdayTitle id={id} head={live} />
      </div>
      {live.opponent && live.theirScore !== null ? (
        <p
          aria-label={text.liveScoreLabel(live.myScore, playerName(live.opponent), live.theirScore)}
          className="flex flex-wrap items-center gap-2 font-semibold"
        >
          <span>{text.you}</span>
          <span className="font-game text-2xl font-black tabular-nums">
            {text.score(live.myScore, live.theirScore)}
          </span>
          <PlayerHead outfit={live.opponent.outfit} />
          <span className="min-w-0 break-words">{playerName(live.opponent)}</span>
        </p>
      ) : (
        <p className="font-game text-2xl font-black tabular-nums">
          {text.athletePoints(live.myScore)}
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <div
          role="progressbar"
          aria-label={text.liveProgress(done, total)}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-2 overflow-hidden rounded-full bg-white/15"
        >
          <div
            className="h-full rounded-full bg-success"
            style={{ width: `${total > 0 ? Math.round((done / total) * 100) : 0}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-sm ${soft}`}>
            {text.liveProgress(done, total)}, {text.updatedAt(live.updatedAt)}
          </p>
          <RefreshButton />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <h3 className={eyebrow}>{text.startersTitle}</h3>
        {live.athletes.length === 0 ? (
          <p className={`text-sm ${soft}`}>{text.noStarter}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {live.athletes.map((a, i) => (
              <li
                key={`${a.name}-${i}`}
                className="flex min-h-12 items-center gap-3 rounded-2xl bg-white/10 px-3 py-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="min-w-0 break-words font-semibold">{a.name}</span>
                    {a.replaces && (
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold text-secondary-foreground">
                        {text.enteredTag}
                      </span>
                    )}
                  </span>
                  <span className={`break-words text-xs ${soft}`}>
                    {[
                      a.discipline,
                      a.result?.mark ??
                        (a.result?.status && a.result.status !== "ok"
                          ? text.athleteStatus(a.result.status)
                          : null),
                      a.result?.place ? text.athletePlace(a.result.place) : null,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                  {a.replaces && (
                    <span className={`break-words text-xs ${soft}`}>
                      {text.replaces(a.replaces)}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "flex-none whitespace-nowrap text-sm font-bold",
                    a.result ? "font-game tabular-nums" : soft,
                  )}
                >
                  {a.result ? text.athletePoints(a.result.points) : text.upcoming(a.startsAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link href={sheetHref} className={cn(buttonVariants({ variant: "muted" }), "w-full")}>
        {text.matchSheet}
      </Link>
    </section>
  );
}

const seasonEnd = messages.managerSeasonEnd;

/**
 * The end of the season on the league page (#1170): the champion or the player's final place, their
 * record and points, « Voir la fin de saison », the final standings, then « Ta saison ».
 */
export function SeasonEndBlocks({ leagueId, end }: { leagueId: string; end: HeadEnd }) {
  const champion = end.rows.some((r) => r.mine && r.champion);
  const base = `/manager/${leagueId}`;
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="season-end" className={cn(nightCard, "items-center text-center")}>
        <Cup className="text-5xl" />
        <h2 id="season-end" className="break-words font-game text-2xl font-black uppercase">
          {champion ? seasonEnd.champion : seasonEnd.place(end.rank, end.players)}
        </h2>
        {!champion && end.champion && (
          <p className="break-words text-sm font-semibold">
            {seasonEnd.championOf(playerName(end.champion))}
          </p>
        )}
        {end.titleChange && (
          <p className="break-words text-sm font-semibold">
            {seasonEnd.titleChange(
              end.titleChange.mine,
              playerName(end.champion ?? { pseudo: null }),
              end.titleChange.former && playerName(end.titleChange.former),
            )}
          </p>
        )}
        <p className="font-game font-black tabular-nums">
          {text.endRecord(end.wins, end.draws, end.losses, end.points)}
        </p>
        <Link
          href={`${base}/fin-de-saison`}
          className={cn(buttonVariants(), "w-full whitespace-normal px-4 py-2 text-center")}
        >
          {text.seeSeasonEnd}
        </Link>
      </section>

      <section aria-labelledby="final-standings" className="flex flex-col gap-2">
        <h2 id="final-standings" className={sectionTitle}>
          {seasonEnd.standingsTitle}
        </h2>
        <StandingsTable rows={end.rows} caption={seasonEnd.standingsCaption} />
      </section>

      <section aria-labelledby="your-season" className="flex flex-col gap-2">
        <h2 id="your-season" className={sectionTitle}>
          {text.yourSeason}
        </h2>
        <dl className="flex flex-col divide-y divide-border rounded-card border border-border bg-card">
          {[
            [text.managerPoints, text.managerPointsValue(end.managerPoints)],
            [
              text.biggestWin,
              end.biggestWin
                ? text.biggestWinValue(
                    end.biggestWin.myScore,
                    end.biggestWin.theirScore,
                    playerName(end.biggestWin.opponent),
                    end.biggestWin.round,
                  )
                : text.noWin,
            ],
            [
              seasonEnd.bestAthlete,
              end.bestAthlete
                ? seasonEnd.bestAthleteValue(end.bestAthlete.name, end.bestAthlete.points)
                : seasonEnd.noBestAthlete,
            ],
            [
              text.bestBuy,
              end.bestBuy
                ? text.bestBuyValue(end.bestBuy.name, end.bestBuy.points, end.bestBuy.paid)
                : text.noBestBuy,
            ],
          ].map(([term, value]) => (
            <div key={term} className="flex min-h-12 flex-col justify-center gap-0.5 px-4 py-2">
              <dt className="text-sm text-muted-foreground">{term}</dt>
              <dd className="break-words font-game text-base font-black">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <Link
            href={`${base}/mercato`}
            className={cn(buttonVariants({ variant: "muted" }), "px-3")}
          >
            {messages.mercatoReview.title}
          </Link>
          <Link
            href={`${base}/equipe`}
            className={cn(buttonVariants({ variant: "muted" }), "px-3")}
          >
            {messages.team.link}
          </Link>
        </div>
      </section>
    </div>
  );
}
