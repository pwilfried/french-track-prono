import Link from "next/link";
import { notFound } from "next/navigation";
import { Animal } from "@/components/band/animal";
import { managerFamilyAnimal } from "@/domain/manager-band";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/components/game/section-title";
import { Lock } from "@/components/game/icons";

import { UseCaseError } from "@/application/errors";
import { getExpressTransfer, type ExpressTransferState } from "@/application/manager-jokers";
import { getMyManagerTeam, type MyManagerTeam } from "@/application/manager-team";
import { ErrorNotice } from "@/components/error-notice";
import { LeagueHero } from "@/components/leagues/league-hero";
import { AthleteCard } from "@/components/manager/athlete-card";
import { inManagerFamily } from "@/domain/manager-rules";
import { athleteHref } from "@/domain/redirect";
import {
  createSupabaseManagerBids,
  createSupabaseManagerCatalogue,
  createSupabaseManagerJokerRepository,
} from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { managerPorts } from "../../data";
import { TransferPanel } from "./transfer-panel";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../../suspension";

const text = messages.team;

/** A figure of the night-blue summary: label, the number alone in fixed-width digits, the unit. */
function Figure({
  label,
  value,
  unit,
  gold = false,
}: {
  label: string;
  value: number;
  unit: string;
  gold?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl bg-white/10 px-3 py-2">
      <dt className="text-xs font-semibold opacity-80">{label}</dt>
      <dd className="flex items-baseline gap-1">
        <span
          className={`font-game text-2xl font-black tabular-nums ${gold ? "text-game-gold" : ""}`}
        >
          {value}
        </span>{" "}
        <span className="text-xs">{unit}</span>
      </dd>
    </div>
  );
}

/**
 * The player's Manager team (#426): a summary (athletes, credits spent and left), then the athletes
 * as cards, by family. Fixed for the season once the mercato is closed, but for one « Transfert
 * express » (#1249), played here. A team under its minimum size or its quotas (« Équipe non conforme », #1165) reads
 * what it misses, and that it plays all the same.
 */
async function MyTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ports = await managerPorts(`/manager/${id}/equipe`);
  const client = await getSessionClient();
  let team: MyManagerTeam | "error";
  let transfer: ExpressTransferState | null = null;
  try {
    [team, transfer] = await Promise.all([
      getMyManagerTeam({
        managerLeagues: ports.managerLeagues,
        bids: createSupabaseManagerBids(client),
        catalogue: createSupabaseManagerCatalogue(client),
      }).execute({ leagueId: id }),
      getExpressTransfer({ jokers: createSupabaseManagerJokerRepository(client) })
        .execute({ leagueId: id })
        .catch((error: unknown) => {
          // Without the card's state, the team still shows; the panel does not.
          if (error instanceof UseCaseError && error.code === "JOKERS_UNAVAILABLE") {
            console.error("express transfer state unavailable:", error.cause);
            return null;
          }
          throw error;
        }),
    ]);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    team = "error";
  }

  const short = team !== "error" && team.athletes.length < team.minTeamSize;
  const names =
    team === "error"
      ? new Map<string, string>()
      : new Map([...team.athletes, ...team.free].map((a) => [a.athleteId, a.name] as const));

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <LeagueHero
        title={text.title}
        subtitle={text.subtitle}
        back={{ href: `/manager/${id}`, label: messages.manager.back }}
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6 md:max-w-3xl">
        <SuspensionBanner />
        {team === "error" ? (
          <ErrorNotice
            retryHref={`/manager/${id}/equipe`}
            message={messages.errors.MANAGER_BIDS_UNAVAILABLE}
          />
        ) : (
          <>
            <section
              aria-labelledby="team-summary"
              className="hero flex flex-col gap-3 rounded-card p-4"
            >
              <h2 id="team-summary" className="sr-only">
                {text.summary}
              </h2>
              <dl className="grid grid-cols-3 gap-3">
                <Figure
                  label={text.athletes}
                  value={team.athletes.length}
                  unit={text.athletesUnit}
                />
                <Figure label={text.spent} value={team.spent} unit={text.creditsUnit} />
                <Figure label={text.left} value={team.left} unit={text.creditsUnit} gold />
              </dl>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                {team.mercatoClosed && <Lock />}
                {team.mercatoClosed ? text.fixed : text.notFixed}
              </p>
            </section>

            {team.mercatoClosed && (short || team.unmet.length > 0) && (
              <div role="status" className="flex flex-col gap-1 rounded-card bg-muted p-4 text-sm">
                {team.unmet.length > 0 && <h2 className="font-bold">{text.nonCompliant.title}</h2>}
                <p className="font-semibold">
                  {[
                    short && text.short(team.athletes.length, team.minTeamSize),
                    team.unmet.length > 0 &&
                      text.nonCompliant.why(
                        team.unmet.map((q) => text.nonCompliant.lacks[q.sex ?? "all"][q.family]),
                      ),
                    text.playsAnyway,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </p>
              </div>
            )}

            {/* One element whether played or not: the panel keeps its « signed » message when the
                page is revalidated after signing. */}
            {team.mercatoClosed && transfer?.inLeague && (
              <TransferPanel
                leagueId={id}
                team={team.athletes.map((a) => ({
                  athleteId: a.athleteId,
                  name: a.name,
                  sex: a.sex,
                  family: a.family,
                  price: a.paid,
                  countryCode: a.countryCode,
                  discipline: a.discipline,
                }))}
                free={team.free}
                rules={{ budget: team.budget, minTeamSize: team.minTeamSize, quotas: team.quotas }}
                open={transfer.open}
                used={
                  transfer.used
                    ? {
                        inName: names.get(transfer.used.inId ?? "") ?? "?",
                        outName: names.get(transfer.used.outId ?? "") ?? "?",
                      }
                    : null
                }
              />
            )}

            {team.athletes.length === 0 ? (
              <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
                {text.empty}
              </p>
            ) : (
              team.quotas.map(({ family: group }) => {
                const athletes = team.athletes.filter((a) => inManagerFamily(group, a.family));
                if (athletes.length === 0) return null;
                return (
                  <section
                    key={group}
                    aria-labelledby={`group-${group}`}
                    className="flex flex-col gap-2"
                  >
                    <h2
                      id={`group-${group}`}
                      className={cn(SECTION_TITLE, "flex items-center gap-2")}
                    >
                      <Animal kind={managerFamilyAnimal(group)} className="size-8 shrink-0" />
                      {text.groups[group]}
                    </h2>
                    <ul
                      aria-labelledby={`group-${group}`}
                      className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6"
                    >
                      {athletes.map((a) => (
                        <li key={a.athleteId}>
                          {/* A card opens the athlete's page, which comes back here (#679). */}
                          <Link
                            href={athleteHref(a.slug, `/manager/${id}/equipe`)}
                            aria-label={messages.athlete.profileOf(a.name)}
                            className="block rounded-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
                          >
                            <AthleteCard athlete={a} paid={a.paid} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default withSuspension(MyTeamPage);
