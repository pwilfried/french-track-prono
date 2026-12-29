import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getFirstLegResult } from "@/application/manager-championship";
import { getMyAthleteForms } from "@/application/manager-scores";
import { getMyLineup, type MyLineup } from "@/application/manager-lineup";
import { getMyManagerJokers, type MyManagerJokers } from "@/application/manager-jokers";
import { LockLine } from "@/components/countdown/lock-line";
import { ErrorNotice } from "@/components/error-notice";
import { LeagueHero } from "@/components/leagues/league-hero";
import { playerName } from "@/components/manager/player-name";
import { jokerValuesOf } from "@/domain/joker-values";
import { cn } from "@/lib/utils";
import {
  createSupabaseManagerBids,
  createSupabaseManagerCatalogue,
  createSupabaseManagerJokerRepository,
  createSupabaseManagerSeasonRepository,
  createSupabaseManagerLineups,
  createSupabaseManagerScoreRepository,
} from "@/infra";

import { messages } from "../../../../messages.fr";
import { loadScale } from "../../../../scale";
import { getSessionClient } from "../../../../session";
import { backToLeague, managerPorts } from "../../../data";
import { JokerPanel } from "./joker-panel";
import { LineupForm } from "./lineup-form";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../../../suspension";

const text = messages.lineup;

/**
 * The player's match sheet for one eligible competition of the league (#427, #1035): the
 * starters on the stadium, the substitutes in order, the reserve and « Valider mon alignement »,
 * until the competition's first prediction lock.
 */
async function LineupPage({ params }: { params: Promise<{ id: string; slug: string }> }) {
  const { id, slug } = await params;
  const path = `/manager/${id}/alignement/${slug}`;
  const ports = await managerPorts(path);
  const client = await getSessionClient();
  let lineup: MyLineup | "error";
  try {
    lineup = await getMyLineup({
      managerLeagues: ports.managerLeagues,
      bids: createSupabaseManagerBids(client),
      catalogue: createSupabaseManagerCatalogue(client),
      lineups: createSupabaseManagerLineups(client),
    }).execute({ leagueId: id, slug, now: new Date().toISOString() });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    if (error.code === "COMPETITION_NOT_FOUND") backToLeague(id);
    lineup = "error";
  }
  // The jokers of the matchday (#1091): the lineup stays usable when they cannot be read.
  let jokers: MyManagerJokers | "error" | null = null;
  if (lineup !== "error" && lineup.mercatoClosed) {
    try {
      jokers = await getMyManagerJokers({
        jokers: createSupabaseManagerJokerRepository(client),
        userId: ports.userId,
      }).execute({ leagueId: id, competitionId: lineup.competitionId });
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      jokers = "error";
    }
  }

  // The average and the form of each athlete (#1457): the lineup stays usable without them.
  let forms: Awaited<ReturnType<ReturnType<typeof getMyAthleteForms>["execute"]>> | undefined;
  if (lineup !== "error" && lineup.mercatoClosed) {
    try {
      forms = await getMyAthleteForms({
        scores: createSupabaseManagerScoreRepository(client),
      }).execute({ leagueId: id, athleteIds: lineup.athletes.map((a) => a.athleteId) });
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
    }
  }

  // The first leg against this opponent (#1459): the lineup stays usable when it cannot be read.
  let firstLeg: Awaited<ReturnType<ReturnType<typeof getFirstLegResult>["execute"]>> = null;
  if (lineup !== "error" && lineup.mercatoClosed) {
    try {
      firstLeg = await getFirstLegResult({
        managerLeagues: ports.managerLeagues,
        season: createSupabaseManagerSeasonRepository(client),
        userId: ports.userId,
      }).execute({ leagueId: id, competitionId: lineup.competitionId });
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
    }
  }

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <LeagueHero
        title={lineup === "error" ? text.title : lineup.name}
        subtitle={text.title}
        back={
          lineup === "error"
            ? { href: `/manager/${id}/alignement`, label: text.title }
            : { href: `/manager/${id}`, label: lineup.leagueName }
        }
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6 md:max-w-3xl">
        <SuspensionBanner />
        {lineup === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.LINEUPS_UNAVAILABLE} />
        ) : !lineup.mercatoClosed ? (
          <p role="status" className="rounded-card bg-muted p-4 text-sm font-semibold">
            {text.notOver}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-muted-foreground">
                <LockLine lockAt={lineup.lockAt} />
              </p>
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-bold",
                  lineup.status === "validated"
                    ? "bg-success-soft text-success-ink"
                    : lineup.status === "todo"
                      ? "bg-gold-soft text-gold-ink"
                      : "bg-muted",
                )}
              >
                {text.tag[lineup.status]}
              </span>
            </div>
            {lineup.status === "locked" && (
              <Link
                href={`/manager/${id}/points/${lineup.slug}`}
                className="inline-flex min-h-11 items-center self-start rounded-full bg-brand px-5 font-bold text-brand-foreground"
              >
                {messages.managerPoints.link} ›
              </Link>
            )}
            {firstLeg && (
              <section
                aria-label={text.firstLeg.title}
                className="rounded-card bg-muted p-4 text-sm"
              >
                <h2 className="font-bold">{text.firstLeg.title}</h2>
                <p>
                  <span className="font-semibold">{text.firstLeg.outcome[firstLeg.outcome]}</span>{" "}
                  {text.firstLeg.line(
                    playerName({ pseudo: firstLeg.opponentPseudo }),
                    firstLeg.myScore,
                    firstLeg.theirScore,
                  )}
                </p>
              </section>
            )}
            <LineupForm
              leagueId={id}
              competitionId={lineup.competitionId}
              slug={lineup.slug}
              places={lineup.places}
              fillable={lineup.fillable}
              athletes={lineup.athletes}
              initial={lineup.placed}
              initialPlan={lineup.plan}
              benchSize={lineup.benchSize}
              divisor={lineup.divisor}
              forms={forms}
              status={lineup.status}
            />
            {jokers === "error" ? (
              <ErrorNotice retryHref={path} message={messages.errors.JOKERS_UNAVAILABLE} />
            ) : (
              jokers && (
                <JokerPanel
                  leagueId={id}
                  competitionId={lineup.competitionId}
                  slug={lineup.slug}
                  lineup={lineup}
                  jokers={jokers}
                  values={jokerValuesOf(await loadScale(lineup.slug))}
                />
              )
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default withSuspension(LineupPage);
