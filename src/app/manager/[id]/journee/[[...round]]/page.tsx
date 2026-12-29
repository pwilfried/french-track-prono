import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import {
  getManagerMatchday,
  type ManagerMatchdayView,
  type MatchdayDuel,
} from "@/application/manager-championship";
import { ErrorNotice } from "@/components/error-notice";
import { ChevronLeft, ChevronRight } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { PlayerHead } from "@/components/game/player-head";
import { playerName } from "@/components/manager/player-name";
import { createSupabaseManagerSeasonRepository } from "@/infra";

import { messages } from "../../../../messages.fr";
import { getSessionClient } from "../../../../session";
import { managerPorts } from "../../../data";

const text = messages.managerChampionship;

const CHECKER = {
  backgroundImage:
    "linear-gradient(45deg,var(--game-finish) 25%,transparent 25%,transparent 75%,var(--game-finish) 75%),linear-gradient(45deg,var(--game-finish) 25%,var(--game-lane) 25%,var(--game-lane) 75%,var(--game-finish) 75%)",
  backgroundSize: "10px 10px",
  backgroundPosition: "0 0, 5px 5px",
} as const;

const DOT: Record<"win" | "draw" | "loss", string> = {
  win: "bg-game-win",
  draw: "bg-game-ink-muted",
  loss: "bg-game-alert",
};

/** The duel seen from the player's side when they play it: the player first. */
function sides(duel: MatchdayDuel, userId: string) {
  const swap = duel.away.userId === userId;
  return swap
    ? { a: duel.away, b: duel.home, aScore: duel.awayScore, bScore: duel.homeScore }
    : { a: duel.home, b: duel.away, aScore: duel.homeScore, bScore: duel.awayScore };
}

function MyDuel({ duel, href, userId }: { duel: MatchdayDuel; href: string; userId: string }) {
  const { a, b, aScore, bScore } = sides(duel, userId);
  const outcome =
    aScore === null || bScore === null
      ? null
      : aScore === bScore
        ? "draw"
        : aScore > bScore
          ? "win"
          : "loss";
  const side = (who: typeof a, score: number | null, me: boolean, dim: boolean) => (
    <span className="flex min-w-0 flex-col items-center gap-1">
      <PlayerHead outfit={who.outfit} size={40} mine={me} />
      <b className="max-w-full break-words text-center text-sm">
        {me ? text.you : playerName(who)}
      </b>
      <b className={`font-game text-[40px] leading-none font-black ${dim ? "opacity-80" : ""}`}>
        {text.score(score)}
      </b>
    </span>
  );
  return (
    <li
      aria-label={text.myDuel}
      className="flex flex-col overflow-hidden rounded-[20px] ring-2 ring-game-gold"
    >
      <div className="grid grid-cols-[1fr_20px_1fr] items-center bg-game-tartan px-3 py-3.5 text-white">
        {side(a, aScore, true, outcome === "loss")}
        <span aria-hidden="true" className="h-full min-h-20 self-stretch" style={CHECKER} />
        {side(b, bScore, false, outcome === "win")}
      </div>
      <div className="flex items-center justify-between gap-2 bg-game-card px-3.5 py-2.5">
        {outcome ? (
          <span className="rounded-full bg-game-win px-2.5 py-0.5 text-[13px] font-extrabold text-game-night">
            {text.myResult[outcome]}
          </span>
        ) : (
          <span className="text-sm text-game-ink-soft">{text.result(null)}</span>
        )}
        <Link
          href={href}
          aria-label={messages.managerDuel.openLabel(playerName(duel.home), playerName(duel.away))}
          className="inline-flex min-h-11 items-center gap-1 text-sm font-bold"
        >
          {text.openDuel}
          <ChevronRight className="size-4" />
        </Link>
      </div>
    </li>
  );
}

function OtherDuel({ duel, href }: { duel: MatchdayDuel; href: string }) {
  const { home, away, homeScore, awayScore, result } = duel;
  const cell = (pseudo: string, score: number | null, won: boolean, end: boolean) => (
    <span className={`flex min-w-0 flex-col ${end ? "items-end text-right" : ""}`}>
      <span className={`max-w-full break-words text-sm ${won ? "font-bold" : ""}`}>{pseudo}</span>
      <b
        className={`font-game text-[26px] leading-none font-black ${
          won ? "text-game-win-text" : result === "draw" ? "" : "text-game-ink-soft"
        }`}
      >
        {text.score(score)}
      </b>
    </span>
  );
  return (
    <li aria-label={text.duelLabel(playerName(home), playerName(away))}>
      <Link
        href={href}
        aria-label={messages.managerDuel.openLabel(playerName(home), playerName(away))}
        className="grid min-h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl bg-game-card px-3.5 py-3 ring-1 ring-game-line"
      >
        {cell(playerName(home), homeScore, result === "home", false)}
        <span className="text-xs text-game-ink-soft">
          {result === "draw" ? text.draw : text.vs}
        </span>
        {cell(playerName(away), awayScore, result === "away", true)}
      </Link>
    </li>
  );
}

/**
 * « La journée » (#433): the row of matchdays, then the head-to-heads of one of them with their
 * scores and results, the player's first. A bonus matchday has none.
 */
export default async function ManagerMatchdayPage({
  params,
}: {
  params: Promise<{ id: string; round?: string[] }>;
}) {
  const { id, round: segments } = await params;
  if (segments && segments.length > 1) notFound();
  const param = segments?.[0];
  const round = param === undefined ? undefined : Number(param);
  if (round !== undefined && (!Number.isInteger(round) || round < 1)) notFound();
  const path = `/manager/${id}/journee${param ? `/${param}` : ""}`;
  const ports = await managerPorts(path);
  const userId = ports.userId;
  let view: ManagerMatchdayView | "not_started" | "error";
  try {
    view = await getManagerMatchday({
      ...ports,
      season: createSupabaseManagerSeasonRepository(await getSessionClient()),
    }).execute({ leagueId: id, round });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND" || error.code === "MATCHDAY_NOT_FOUND") notFound();
    view = error.code === "MANAGER_SEASON_NOT_STARTED" ? "not_started" : "error";
  }

  const back = { href: `/manager/${id}`, label: messages.manager.back };
  const head = (backLabel: string, subtitle?: string) => (
    <header className="mx-auto flex w-full max-w-md flex-col gap-1 px-4 pt-3">
      <Link
        href={back.href}
        aria-label={backLabel}
        className="-ml-3 inline-flex min-h-11 items-center gap-1 self-start pl-3 pr-3 text-sm font-bold text-game-ink-soft"
      >
        <ChevronLeft className="size-4" />
        {backLabel}
      </Link>
      {subtitle && <p className="break-words text-sm text-game-ink-soft">{subtitle}</p>}
      <h1 className={`${PAGE_TITLE} text-[42px]`}>{text.matchdayLink}</h1>
    </header>
  );
  if (typeof view === "string") {
    return (
      <main id="main" className="game-surface flex flex-1 flex-col">
        {head(back.label)}
        <div className="mx-auto w-full max-w-md px-4 py-6">
          {view === "error" ? (
            <ErrorNotice retryHref={path} message={messages.errors.MANAGER_SEASON_UNAVAILABLE} />
          ) : (
            <p role="status" className="rounded-card bg-muted p-4 text-sm font-semibold">
              {messages.errors.MANAGER_SEASON_NOT_STARTED}
            </p>
          )}
        </div>
      </main>
    );
  }

  const mine = view.duels.find((d) => d.mine);
  const others = view.duels.filter((d) => !d.mine);
  const duelHref = (d: MatchdayDuel) =>
    `/manager/${id}/confrontation/${view.round}/${d.home.userId}`;
  const tile =
    "flex min-h-[52px] w-12 flex-none flex-col items-center justify-center gap-0.5 rounded-xl";

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      {head(view.leagueName)}
      <div className="mx-auto flex w-full max-w-md flex-col gap-[18px] px-4 pb-7 pt-3">
        <nav aria-label={text.matchdays} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
          {view.matchdays.map((m) => {
            const current = m.round === view.round;
            return (
              <Link
                key={m.round}
                href={`/manager/${id}/journee/${m.round}`}
                aria-current={current ? "page" : undefined}
                aria-label={text.matchdayTile(m.round, m.mine)}
                className={`${tile} ${current ? "bg-game-gold text-game-night" : "bg-game-card ring-1 ring-game-line"}`}
              >
                <b aria-hidden="true" className="font-game text-lg leading-none font-black">
                  {text.matchdayTab(m.round)}
                </b>
                {m.mine ? (
                  <span aria-hidden="true" className={`size-[7px] rounded-full ${DOT[m.mine]}`} />
                ) : m.state === "bonus" ? (
                  <span aria-hidden="true" className="text-[10px]">
                    {text.bonusTag}
                  </span>
                ) : m.state === "upcoming" ? (
                  <span aria-hidden="true" className="text-[10px]">
                    {text.upcomingTag}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <p className="text-sm text-game-ink-soft">
          {text.matchdayLine(view.round, view.competitionName, text.state[view.state])}
        </p>

        {view.state === "bonus" ? (
          <p
            role="status"
            className="rounded-[14px] bg-game-inset p-3.5 text-[13px] leading-snug text-game-ink-soft"
          >
            {text.bonusText(view.round)}
          </p>
        ) : view.state === "not_played" ? (
          <p role="status" className="rounded-card bg-muted p-4 text-sm font-semibold">
            {text.notPlayedText}
          </p>
        ) : (
          <>
            {mine && (
              <ul>
                <MyDuel duel={mine} href={duelHref(mine)} userId={userId} />
              </ul>
            )}
            {others.length > 0 && (
              <section aria-labelledby="duels" className="flex flex-col gap-2">
                <h2 id="duels" className="font-game text-2xl leading-none font-black uppercase">
                  {mine ? text.otherDuels : text.duels}
                </h2>
                <ul aria-labelledby="duels" className="flex flex-col gap-2">
                  {others.map((d) => (
                    <OtherDuel key={d.home.userId} duel={d} href={duelHref(d)} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        <Link
          href={`/manager/${id}/classement`}
          className="inline-flex min-h-11 items-center gap-1 font-bold"
        >
          {text.standingsLink}
          <ChevronRight className="size-4" />
        </Link>
      </div>
    </main>
  );
}
