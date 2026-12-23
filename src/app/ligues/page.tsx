import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import {
  listLeftLeagues,
  listMyLeagues,
  listPublicLeagues,
  type League,
  type LeftLeague,
  type PublicLeague,
} from "@/application/leagues";
import { getLeagueRanking, standingIn } from "@/application/rankings";
import { ErrorNotice } from "@/components/error-notice";
import { DiscoverLeagues } from "@/components/leagues/discover-leagues";
import {
  JoinPublicLeagueForm,
  RejoinLeagueForm,
  ReportLeagueForm,
} from "@/components/leagues/league-forms";
import { LeagueCard } from "@/components/leagues/league-card";
import { OfficialLeague } from "@/components/leagues/official-league";
import { LeaguesDemo, VisitorTeaser } from "@/components/shell/visitor-teaser";
import { ViewTabs } from "@/components/ui/view-tabs";
import { leagueCapacity, publicLeaguesNotice } from "@/domain/league";
import type { LeagueFamily } from "@/domain/league-families";
import { leagueProgress, leagueSummary, nextLeagueCompetition } from "@/domain/league-list";

import { currentCompetitionDay, currentDay, loadCompetitions } from "../competition";
import { messages } from "../messages.fr";
import { paramText } from "../search-params";
import { getCurrentUser } from "../session";
import { leaguePorts, loadLeagueEvents } from "./data";

const text = messages.leagues;
type Tab = "mes-ligues" | "decouvrir";
type Row = { league: League; standing: ReturnType<typeof standingIn> };

/**
 * The « Ligues » tab (#662): « Créer une ligue » and « J'ai un code », then « Mes ligues · N »
 * (summed-up cards with my place) or « Découvrir » (the official league, then the public leagues
 * to search, filter by family and sort). The tab lives in the URL (`?onglet=decouvrir`). A visitor
 * sees what a league is, an example and « Se connecter » (#934).
 */
export default async function LeaguesPage({
  searchParams,
}: {
  searchParams: Promise<{
    onglet?: string | string[];
    /** The league just left, with the place kept in it (#1202). */
    quittee?: string | string[];
    rang?: string | string[];
    pts?: string | string[];
  }>;
}) {
  const query = await searchParams;
  const tab: Tab = paramText(query.onglet) === "decouvrir" ? "decouvrir" : "mes-ligues";
  const leftId = tab === "mes-ligues" ? paramText(query.quittee) : undefined;
  const back = tab === "decouvrir" ? "/ligues?onglet=decouvrir" : "/ligues";
  if (!(await getCurrentUser())) {
    return (
      <VisitorTeaser
        title={messages.nav.leagues}
        intro={messages.visitorTeaser.leagues.text}
        back={back}
      >
        <LeaguesDemo withNote />
      </VisitorTeaser>
    );
  }
  const ports = await leaguePorts(back);
  let mine: League[] = [];
  let rows: Row[] = [];
  let publics: PublicLeague[] = [];
  let left: LeftLeague[] = [];
  let failed = false;
  try {
    [mine, publics, left] = await Promise.all([
      listMyLeagues(ports).execute(),
      tab === "decouvrir" ? listPublicLeagues(ports).execute() : Promise.resolve([]),
      leftId ? listLeftLeagues(ports).execute() : Promise.resolve([]),
    ]);
    if (tab === "mes-ligues") {
      // One ranking per league: fine for the few leagues a player is in.
      rows = await Promise.all(
        mine.map(async (league) => {
          const ranking = await getLeagueRanking(ports).execute({
            leagueId: league.id,
            competitionSlugs: league.competitionSlugs,
            families: league.families,
            competitionAddedAt: league.competitionAddedAt,
            today: currentCompetitionDay(),
          });
          return { league, standing: standingIn(ranking, ports.userId) };
        }),
      );
    }
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    failed = true;
  }

  const { coming, past } = await loadCompetitions();
  const competitions = [...coming, ...past];
  const today = currentDay();
  // The official league has its own block above the public ones while the player is not in it.
  const official = publics.find((l) => l.isOfficial);
  // Just left (#1202): where the player stays in the ranking, and the way back.
  const justLeft = left.find((l) => l.id === leftId);
  const [leftRank, leftPoints] = [Number(paramText(query.rang)), Number(paramText(query.pts))];
  const leftPlace =
    Number.isInteger(leftRank) && leftRank > 0 && Number.isInteger(leftPoints)
      ? text.leftPlace(leftRank, leftPoints)
      : text.leftNoPlace;
  const others = publics.filter((l) => !l.isOfficial);
  // The events that count in each league (#1256): its families only. Read for the leagues of the
  // tab shown, the started ones in « Découvrir »; null when they cannot be read.
  const progressOf = async (
    slugs: string[],
    families: { family: LeagueFamily; addedAt: string | null }[],
  ) => {
    try {
      return leagueProgress(await loadLeagueEvents({ competitionSlugs: slugs, families }));
    } catch {
      return undefined;
    }
  };
  const mineProgress = new Map(
    tab === "mes-ligues" && !failed
      ? await Promise.all(
          rows.map(
            async ({ league }) =>
              [
                league.id,
                await progressOf(league.competitionSlugs, league.families ?? []),
              ] as const,
          ),
        )
      : [],
  );
  const otherProgress = new Map(
    tab === "decouvrir" && !failed
      ? await Promise.all(
          others
            .filter((l) => (l.lockedEvents ?? 0) > 0)
            .map(
              async (l) =>
                [
                  l.id,
                  await progressOf(
                    l.competitionSlugs,
                    (l.families ?? []).map((family) => ({ family, addedAt: null })),
                  ),
                ] as const,
            ),
        )
      : [],
  );

  const tabs: { id: Tab; label: string; href: string; count?: number }[] = [
    { id: "mes-ligues", label: text.listTabs.mine, href: "/ligues", count: mine.length },
    { id: "decouvrir", label: text.listTabs.discover, href: "/ligues?onglet=decouvrir" },
  ];

  const renderRow = ({ league, standing }: Row) => (
    <li key={league.id}>
      <LeagueCard
        href={`/ligues/${league.id}`}
        name={league.name}
        memberCount={league.memberCount}
        summary={leagueSummary(league.competitionSlugs, competitions)}
        next={nextLeagueCompetition(league.competitionSlugs, competitions, today)}
        isPublic={league.isPublic}
        isOfficial={league.isOfficial}
        families={league.families?.map((f) => f.family)}
        standing={standing}
        points={standing?.points ?? 0}
        progress={mineProgress.get(league.id)}
        capacity={league.isOfficial ? undefined : leagueCapacity(league.isPublic)}
        closed={league.closedAt !== undefined}
      />
    </li>
  );

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-[18px] pb-6">
        <h1 className="font-game text-[44px] leading-[0.95] font-black uppercase">
          {messages.nav.leagues}
        </h1>
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            href="/ligues/creer"
            className="inline-flex min-h-[52px] items-center justify-center rounded-2xl bg-game-action px-3 text-base font-extrabold text-white shadow-[0_4px_0_var(--game-action-shadow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
          >
            {text.create}
          </Link>
          <Link
            href="/ligues/rejoindre"
            className="inline-flex min-h-[52px] items-center justify-center rounded-2xl border-2 border-game-edge-strong px-3 text-base font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
          >
            {text.haveCode}
          </Link>
        </div>

        <ViewTabs
          label={text.listTabsLabel}
          tabs={tabs}
          selected={tab}
          idPrefix="onglet"
          panelId="ligues-vue"
          tone="game"
        />

        <div
          id="ligues-vue"
          role="tabpanel"
          aria-labelledby={`onglet-${tab}`}
          className="flex flex-col gap-3"
        >
          {failed ? (
            <ErrorNotice
              retryHref={tabs.find((t) => t.id === tab)!.href}
              message={messages.errors.LEAGUES_UNAVAILABLE}
            />
          ) : tab === "mes-ligues" ? (
            <>
              {justLeft && (
                <section
                  role="status"
                  className="flex flex-col gap-3 rounded-[18px] border-2 border-dashed border-game-edge-strong bg-game-card p-4"
                >
                  <p className="text-sm">
                    <strong className="block break-words text-foreground">
                      {text.leftTitle(justLeft.name)}
                    </strong>
                    {leftPlace}
                  </p>
                  <RejoinLeagueForm leagueId={justLeft.id} />
                </section>
              )}
              {rows.length === 0 ? (
                <p className="rounded-[18px] bg-game-card p-4 text-sm text-game-ink-soft">
                  <strong className="block text-game-ink">{text.emptyTitle}</strong>
                  {text.emptyText}
                </p>
              ) : (
                <>
                  <ul aria-label={text.myLeagues} className="flex flex-col gap-2">
                    {rows.filter((r) => !r.league.closedAt).map(renderRow)}
                  </ul>
                  {rows.some((r) => r.league.closedAt) && (
                    <section aria-labelledby="closed-leagues" className="flex flex-col gap-2 pt-2">
                      <h2
                        id="closed-leagues"
                        className="border-b border-game-edge pb-1 text-sm font-bold text-game-ink-soft"
                      >
                        {messages.leagues.seasons.closedGroup}
                      </h2>
                      <ul className="flex flex-col gap-2">
                        {rows.filter((r) => r.league.closedAt).map(renderRow)}
                      </ul>
                    </section>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              {official && (
                <OfficialLeague name={official.name} memberCount={official.memberCount}>
                  <JoinPublicLeagueForm
                    leagueId={official.id}
                    name={official.name}
                    label={text.officialJoin(official.name)}
                  />
                </OfficialLeague>
              )}
              <section aria-labelledby="public-leagues" className="flex flex-col gap-2.5">
                <h2
                  id="public-leagues"
                  className="font-game text-[26px] leading-none font-black uppercase"
                >
                  {text.publicTitle}
                </h2>
                <DiscoverLeagues
                  // The official league, shown above while I am not in it, is a public one too.
                  notice={
                    text.publicNotice[
                      official
                        ? "no_other"
                        : publicLeaguesNotice(
                            mine.filter((l) => l.isPublic),
                            ports.userId,
                          )
                    ]
                  }
                  leagues={others.map((league) => ({
                    id: league.id,
                    name: league.name,
                    memberCount: league.memberCount,
                    createdAt: league.createdAt,
                    families: league.families,
                    lockedEvents: league.lockedEvents,
                    progress: otherProgress.get(league.id),
                    summary: leagueSummary(league.competitionSlugs, competitions),
                    join: <JoinPublicLeagueForm leagueId={league.id} name={league.name} />,
                    report: <ReportLeagueForm leagueId={league.id} name={league.name} flag />,
                  }))}
                />
              </section>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
