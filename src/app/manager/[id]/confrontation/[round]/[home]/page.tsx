import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "@/components/game/icons";

import { UseCaseError } from "@/application/errors";
import { getManagerDuel, type ManagerDuelView } from "@/application/manager-duel";
import { ErrorNotice } from "@/components/error-notice";
import { ChipStatus } from "@/components/ui/chip-status";
import { LeagueHero } from "@/components/leagues/league-hero";
import { DuelPlaces } from "@/components/manager/duel-places";
import { DuelStadium } from "@/components/manager/duel-stadium";
import { playerName } from "@/components/manager/player-name";
import { DuelJokers } from "@/components/manager/manager-jokers";
import {
  createSupabaseManagerCatalogue,
  createSupabaseManagerDuelRepository,
  createSupabaseManagerJokerRepository,
  createSupabaseManagerSeasonRepository,
} from "@/infra";

import { messages } from "../../../../../messages.fr";
import { getSessionClient } from "../../../../../session";
import { backToLeague, managerPorts } from "../../../../data";

const text = messages.managerDuel;
const championship = messages.managerChampionship;

/**
 * « Une confrontation » (#605), as in the validated mock-up « Confrontation stade contre stade »
 * (#775) and « Manager, feuille de match » (#1036): back to the matchday under the league's name,
 * the matchday live or over, both scores (the player's in gold) and the result, the two stadiums
 * with each athlete's points (« R » / « T » on a substitute who counted), then « Place par
 * place », the result and the leg. Every participant of the league reads it once the competition is locked; the
 * lineups stay secret before.
 */
export default async function ManagerDuelPage({
  params,
}: {
  params: Promise<{ id: string; round: string; home: string }>;
}) {
  const { id, round: param, home } = await params;
  const round = Number(param);
  if (!Number.isInteger(round) || round < 1) notFound();
  const path = `/manager/${id}/confrontation/${param}/${home}`;
  const ports = await managerPorts(path);
  const client = await getSessionClient();
  let view: ManagerDuelView | "error";
  try {
    view = await getManagerDuel({
      ...ports,
      season: createSupabaseManagerSeasonRepository(client),
      duels: createSupabaseManagerDuelRepository(client),
      catalogue: createSupabaseManagerCatalogue(client),
      jokers: createSupabaseManagerJokerRepository(client),
    }).execute({ leagueId: id, round, home });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    if (error.code === "MATCHDAY_NOT_FOUND") backToLeague(id);
    view = "error";
  }

  const back = {
    href: `/manager/${id}/journee/${param}`,
    label: championship.matchdayTitle(round),
  };
  if (view === "error") {
    return (
      <main id="main" className="flex flex-1 flex-col">
        <LeagueHero title={text.title} subtitle={text.subtitle(round)} back={back} />
        <div className="mx-auto w-full max-w-md px-4 py-6">
          <ErrorNotice retryHref={path} message={messages.errors.MANAGER_SEASON_UNAVAILABLE} />
        </div>
      </main>
    );
  }

  const { top, bottom } = view;
  const details = [
    view.leg && text.leg[view.leg],
    view.mine ? text.venue(bottom.home) : null,
    view.competitionName,
  ].filter(Boolean);
  const live = bottom.score === null;
  const sides = {
    top: {
      pseudo: playerName(top.participant),
      linedUp: top.linedUp,
      score: top.score,
      cards: top.cards,
    },
    bottom: {
      pseudo: playerName(bottom.participant),
      linedUp: bottom.linedUp,
      score: bottom.score,
      cards: bottom.cards,
    },
  };
  const toCome = new Set(
    [...top.cards, ...bottom.cards]
      .filter((c) => c !== null && c.points === null)
      .map((c) => c!.discipline),
  ).size;

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6 md:max-w-3xl">
        <header className="flex flex-col gap-2">
          <h1 className="sr-only">{text.title}</h1>
          <Link
            href={back.href}
            className="inline-flex min-h-11 items-center gap-1 self-start font-game text-xl font-black text-nuit dark:text-foreground"
          >
            <span aria-hidden>‹</span>
            <span className="break-words">{view.leagueName}</span>
          </Link>
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <span className="text-muted-foreground">
              {view.locked ? text.day(view.round, live) : text.subtitle(view.round)}
            </span>
            {view.locked && toCome > 0 && (
              <span className="font-game font-semibold text-nuit dark:text-foreground">
                {text.eventsToCome(toCome)}
              </span>
            )}
          </p>
          {top.score !== null && bottom.score !== null && (
            <p
              aria-label={text.scores}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 font-game text-2xl font-black tabular-nums"
            >
              <span className="text-nuit dark:text-foreground">{top.score}</span>
              <span aria-hidden className="text-muted-foreground">
                –
              </span>
              <span className="text-gold-ink">{bottom.score}</span>
              {view.outcome && (
                <ChipStatus tone={view.outcome.outcome === "win" ? "gold" : "neutral"}>
                  {text.result[view.outcome.outcome]}
                </ChipStatus>
              )}
            </p>
          )}
        </header>

        {view.locked ? (
          <DuelStadium places={view.places} mine={view.mine} divisor={view.divisor} {...sides} />
        ) : (
          <p
            role="status"
            className="flex items-center gap-2 rounded-card bg-muted p-4 text-sm font-semibold"
          >
            <Lock />
            {text.secret}
          </p>
        )}

        {view.locked && (
          <DuelJokers
            sides={[
              { pseudo: playerName(top.participant), joker: top.joker },
              { pseudo: playerName(bottom.participant), joker: bottom.joker },
            ]}
          />
        )}

        {!live && bottom.linedUp && (
          <DuelPlaces places={view.places} mine={sides.bottom} theirs={sides.top} />
        )}

        <section
          aria-label={text.summary}
          className="flex flex-col gap-1 rounded-card bg-muted p-4 text-sm"
        >
          <p className="font-bold">
            {view.outcome
              ? text.outcome(view.outcome.outcome, view.outcome.points)
              : !view.mine && view.result
                ? championship.result(view.result)
                : `${playerName(top.participant)} ${championship.vs} ${playerName(bottom.participant)}`}
          </p>
          <p className="text-muted-foreground">{details.join(", ")}</p>
        </section>

        <Link
          href={`/manager/${id}/classement`}
          className="inline-flex min-h-11 items-center font-semibold text-brand dark:text-secondary"
        >
          {championship.standingsLink} ›
        </Link>
      </div>
    </main>
  );
}
