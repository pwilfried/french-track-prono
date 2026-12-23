import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SECTION_TITLE } from "@/components/game/section-title";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { getMyManagerBids } from "@/application/manager-bids";
import { getMyManagerDraft } from "@/application/manager-drafts";
import { browseManagerCatalogue } from "@/application/manager-catalogue";
import { getManagerLeague } from "@/application/manager-leagues";
import { managerRoundStatus } from "@/application/manager-round-status";
import { getManagerRevealRounds, getManagerRoundReveal } from "@/application/manager-reveal";
import { getMyManagerTeam } from "@/application/manager-team";
import { ErrorNotice } from "@/components/error-notice";
import { LeagueHead } from "@/components/manager/league-head";
import { BidsRecapBar } from "@/components/manager/bids-recap";
import { CatalogueCard } from "@/components/manager/catalogue-card";
import { CatalogueFilters } from "@/components/manager/catalogue-filters";
import { familyWords } from "@/components/manager/family-gap";
import { FirstMercatoGate } from "@/components/manager/first-mercato";
import { familyList } from "@/components/manager/family-list";
import { quotaSentence } from "@/components/manager/quota-sentence";
import { MercatoBanner } from "@/components/manager/mercato-banner";
import { buildSentence, TeamBuildCard } from "@/components/manager/team-build-card";
import { buttonVariants } from "@/components/ui/button";
import { referenceSeason } from "@/domain/athlete-list";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";
import { GAMES_BEFORE_CURRENT_SEASON } from "@/domain/manager-price";
import { seasonName } from "@/domain/season";
import {
  CATALOGUE_SORTS,
  DEFAULT_CATALOGUE_SORT,
  PARTICIPATION_FILTERS,
  type CatalogueSort,
  type ParticipationFilter,
} from "@/domain/manager-catalogue";
import { teamBuild } from "@/domain/manager-build";
import { athleteHref } from "@/domain/redirect";
import {
  ALL_MANAGER_FAMILIES,
  MANAGER_SEXES,
  type ManagerFamily,
  type ManagerSex,
} from "@/domain/manager-rules";
import {
  createPublicSupabaseClient,
  createSupabaseAthleteDirectory,
  createSupabaseManagerBids,
  createSupabaseManagerCatalogue,
  createSupabaseManagerDrafts,
  createSupabaseManagerReveals,
} from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { BidForm } from "../../bid-form";
import { managerPorts } from "../../data";
import { DraftPanel, DraftValidated } from "../../draft-panel";
import { MyBidsPanel } from "../../my-bids-panel";

const text = messages.catalogue;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-card px-2.5 text-base";

type Params = {
  guide?: string;
  q?: string;
  sexe?: string;
  famille?: string;
  libres?: string;
  participation?: string;
  tri?: string;
  epreuve?: string;
  budget?: string;
  encheres?: string;
  page?: string;
  /** « valide » once the draft is validated, with the lines set aside (`athleteId:CODE,…`). */
  brouillon?: string;
  ecartes?: string;
};

/** The reasons a line of the draft is set aside at its validation (#1167). */
const SET_ASIDE_CODES = new Set<ErrorCode>([
  "ATHLETE_NOT_IN_CATALOGUE",
  "ATHLETE_TAKEN",
  "MANAGER_BID_BELOW_PRICE",
  "MANAGER_BID_OVER_BUDGET",
]);

/** The lines set aside, read from the address: bounded, and only the known reasons. */
function setAsideOf(value: string | undefined): { athleteId: string; code: ErrorCode }[] {
  return (value ?? "")
    .slice(0, 4000)
    .split(",")
    .slice(0, 60)
    .flatMap((pair) => {
      const [athleteId = "", code = ""] = pair.split(":");
      return athleteId && SET_ASIDE_CODES.has(code as ErrorCode)
        ? [{ athleteId, code: code as ErrorCode }]
        : [];
    });
}

/** A league the player is not in is not found; any other refusal shows as an error. */
function caught(error: unknown): "error" {
  if (!(error instanceof UseCaseError)) throw error;
  if (error.code === "LEAGUE_NOT_FOUND") notFound();
  return "error";
}

/**
 * The mercato catalogue of a league (#421): search and filters in the address, so they work
 * without script and survive a reload; a page of 30 athletes at a time. The filters are one row
 * of chips that apply at once, so the first athlete shows without scrolling on a phone (#497).
 * Before the mercato opens, a band says when and who plays; the catalogue shows without bids (#620),
 * but takes a draft of bids, kept until round 1 where the player validates it (#1167).
 */
export default async function CataloguePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  const { id } = await params;
  const search = await searchParams;
  const ports = await managerPorts(`/manager/${id}/catalogue`);
  const sex = MANAGER_SEXES.includes(search.sexe as ManagerSex)
    ? (search.sexe as ManagerSex)
    : null;
  const family = ALL_MANAGER_FAMILIES.find((f) => f === search.famille) ?? null;
  // Available athletes show by default; « libres=0 » shows the taken ones too (#1087).
  const availableOnly = search.libres !== "0";
  const participation = PARTICIPATION_FILTERS.find((p) => p === search.participation) ?? null;
  const sort = CATALOGUE_SORTS.find((t) => t === search.tri) ?? DEFAULT_CATALOGUE_SORT;
  const discipline = family ? (search.epreuve?.slice(0, 60) ?? null) : null;
  const inBudget = search.budget === "1";
  const myBids = search.encheres === "1";
  const query = search.q ?? "";

  const client = await getSessionClient();
  const catalogue = createSupabaseManagerCatalogue(client);
  const mine = await getMyManagerBids({ bids: createSupabaseManagerBids(client), catalogue })
    .execute({ leagueId: id })
    .catch(caught);
  const validated = search.brouillon === "valide";
  const setAside = validated ? setAsideOf(search.ecartes) : [];
  const [view, reveals, league, team, draft, named, game] = await Promise.all([
    browseManagerCatalogue({ catalogue })
      .execute({
        leagueId: id,
        query,
        filter: {
          sex,
          family,
          discipline,
          availableOnly,
          participation,
          maxPrice: inBudget && mine !== "error" ? mine.available : null,
          onlyIds: myBids && mine !== "error" ? new Set(mine.bids.map((b) => b.athleteId)) : null,
        },
        sort,
        page: Number(search.page) || 1,
      })
      .catch(caught),
    getManagerRevealRounds({ reveals: createSupabaseManagerReveals(client) })
      .execute({ leagueId: id })
      .catch(caught),
    getManagerLeague(ports).execute({ id }).catch(caught),
    getMyManagerTeam({
      managerLeagues: ports.managerLeagues,
      bids: createSupabaseManagerBids(client),
      catalogue,
    })
      .execute({ leagueId: id })
      .catch(caught),
    // The draft of bids, kept from joining the league to the end of round 1 (#1167).
    getMyManagerDraft({ drafts: createSupabaseManagerDrafts(client), catalogue })
      .execute({ leagueId: id })
      .catch(caught),
    // The names of the lines set aside at the validation of the draft.
    setAside.length > 0 ? catalogue.list(id).catch(() => []) : [],
    // The season the participation is read in (#1266).
    createSupabaseAthleteDirectory(createPublicSupabaseClient())
      .gameSeason()
      .catch(() => null),
  ]);
  const readIn = game
    ? referenceSeason(game.currentSeason, game.gamesPlayed, GAMES_BEFORE_CURRENT_SEASON)
    : null;
  const season = readIn === null ? "" : seasonName(readIn);
  // The player's bids of the last closed round, « gagnée » or « perdue » (#1606).
  const lastClosed = reveals !== "error" ? reveals.rounds.at(-1) : undefined;
  const lastRound =
    lastClosed === undefined
      ? null
      : await getManagerRoundReveal({
          reveals: createSupabaseManagerReveals(client),
          bids: createSupabaseManagerBids(client),
          catalogue,
          managerLeagues: ports.managerLeagues,
        })
          .execute({ leagueId: id, round: lastClosed, userId: ports.userId })
          .catch(() => null);
  // The first visit after the close of a round opens its reveal, once (#604).
  if (reveals !== "error" && reveals.toReveal !== null) {
    redirect(`/manager/${id}/tour/${reveals.toReveal}`);
  }
  // Before the mercato opens, the draft is changed from the catalogue; during round 1, from its
  // panel, until it is validated (#1167).
  const draftStage =
    mine === "error" || draft === "error"
      ? null
      : !mine.mercatoOpen && !mine.mercatoClosed
        ? ("before" as const)
        : mine.mercatoOpen &&
            !mine.mercatoDone &&
            mine.round?.round === 1 &&
            !mine.round.done &&
            draft.lines.length > 0
          ? ("round1" as const)
          : null;
  // Before the opening the team under construction counts the draft, like bids (#1167).
  const drafted = draftStage === "before" && draft !== "error" ? draft : null;
  // The team under construction counts the bids too, apart from the athletes won (#1088).
  const build =
    league === "error" || team === "error" || mine === "error"
      ? null
      : teamBuild(
          league.rules,
          [
            ...team.athletes,
            ...[...mine.bids, ...(drafted?.lines ?? [])].flatMap((b) =>
              b.sex && b.family ? [{ sex: b.sex, family: b.family, pending: true }] : [],
            ),
          ],
          mine.available - (drafted?.reserved ?? 0),
          {
            spent: mine.spent + mine.reserved + (drafted?.reserved ?? 0),
            budget: mine.budget,
          },
        );
  // « J'ai fini mon mercato » needs a compliant team, of the athletes won only (#1166).
  const won =
    league === "error" || team === "error" || mine === "error"
      ? null
      : teamBuild(league.rules, team.athletes, mine.available);
  const blocked =
    won === null || won.complete
      ? null
      : text.closeMineBlocked(buildSentence(won, mine === "error" ? 0 : mine.available));
  const bidOf = new Map(mine === "error" ? [] : mine.bids.map((b) => [b.athleteId, b.amount]));
  const draftOf = new Map((drafted?.lines ?? []).map((l) => [l.athleteId, l.amount]));
  const nameOf = new Map(
    named === "not_member" ? [] : named.map((a): [string, string] => [a.athleteId, a.name]),
  );

  type Change = Partial<{
    sex: ManagerSex | null;
    family: ManagerFamily | null;
    discipline: string | null;
    availableOnly: boolean;
    participation: ParticipationFilter | null;
    inBudget: boolean;
    myBids: boolean;
    sort: CatalogueSort;
    page: number;
  }>;
  /** The address of the catalogue with some filters changed; a new filter starts at page 1. */
  const href = (change: Change) => {
    const next = {
      sex,
      family,
      discipline,
      availableOnly,
      participation,
      inBudget,
      myBids,
      sort,
      page: 1,
      ...change,
    };
    // Another family has other disciplines.
    if (change.family !== undefined && !("discipline" in change)) next.discipline = null;
    const params = new URLSearchParams({
      ...(query && { q: query }),
      ...(next.sex && { sexe: next.sex }),
      ...(next.family && { famille: next.family }),
      ...(next.family && next.discipline && { epreuve: next.discipline }),
      ...(!next.availableOnly && { libres: "0" }),
      ...(next.participation && { participation: next.participation }),
      ...(next.inBudget && { budget: "1" }),
      ...(next.myBids && { encheres: "1" }),
      ...(next.sort !== DEFAULT_CATALOGUE_SORT && { tri: next.sort }),
      ...(next.page > 1 && { page: String(next.page) }),
    }).toString();
    return `/manager/${id}/catalogue${params && `?${params}`}`;
  };
  const pageHref = (page: number) => href({ page });
  const filtered = Boolean(
    query || sex || family || discipline || !availableOnly || participation || inBudget || myBids,
  );

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <LeagueHead
        name={text.title}
        subtitle={text.subtitle}
        back={{
          href: `/manager/${id}`,
          // Back to the league the player comes from, by its name (#987).
          label: league === "error" ? messages.manager.back : league.name,
        }}
      />
      {league !== "error" && (
        <FirstMercatoGate
          rules={{
            budget: league.rules.budget,
            perFamily: league.rules.lineup.perFamily,
            families: familyList(league.rules.lineup),
            quota: quotaSentence(league.rules.quotas),
            starters: league.rules.lineup.max,
            bench: league.rules.lineup.bench,
            minTeamSize: league.rules.minTeamSize,
          }}
          open={search.guide !== undefined}
          returnHref={`/manager/${id}/catalogue`}
        />
      )}
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6 md:max-w-3xl">
        {validated && (
          <DraftValidated
            setAside={setAside.map((l) => ({
              ...l,
              name: nameOf.get(l.athleteId) ?? text.draft.unknownAthlete,
            }))}
          />
        )}
        {draftStage === "round1" && draft !== "error" && mine !== "error" && (
          <DraftPanel
            leagueId={id}
            draft={draft}
            budget={mine.budget - mine.spent}
            stage="round1"
          />
        )}
        {mine === "error" ? (
          <ErrorNotice
            retryHref={`/manager/${id}/catalogue`}
            message={messages.errors.MANAGER_BIDS_UNAVAILABLE}
          />
        ) : mine.mercatoOpen || mine.mercatoClosed ? (
          <MyBidsPanel
            leagueId={id}
            bids={mine}
            lastRound={lastRound}
            blocked={blocked}
            build={build}
            need={build ? buildSentence(build, mine.available) : null}
            status={
              mine.round && league !== "error"
                ? managerRoundStatus({
                    participants: league.participants,
                    finishedBy: mine.round.finishedBy,
                    me: ports.userId,
                  })
                : undefined
            }
          />
        ) : league === "error" ? (
          <ErrorNotice
            retryHref={`/manager/${id}/catalogue`}
            message={messages.errors.LEAGUES_UNAVAILABLE}
          />
        ) : (
          // Before the mercato: when it opens and who plays, no bid yet (#620).
          <MercatoBanner opensAt={league.mercato.startsAt} participants={league.participants} />
        )}
        {/* The recap by family stays on top while the player scrolls the list (#1168). */}
        {build && mine !== "error" && mine.mercatoOpen && !mine.mercatoDone && (
          <BidsRecapBar build={build} engaged={mine.spent + mine.reserved} budget={mine.budget} />
        )}
        <Link
          href={`/manager/${id}/catalogue?guide=1`}
          prefetch={false}
          className="inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4"
        >
          {text.firstMercato.open}
        </Link>
        {reveals !== "error" && reveals.rounds.length > 0 && (
          <nav aria-labelledby="round-results" className="flex flex-col gap-2">
            <h2 id="round-results" className={SECTION_TITLE}>
              {messages.roundReveal.roundsTitle}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {reveals.rounds.map((round) => (
                <li key={round}>
                  <Link
                    href={`/manager/${id}/tour/${round}?vue=toutes`}
                    prefetch={false}
                    className={buttonVariants({ variant: "muted" })}
                  >
                    {messages.roundReveal.roundLink(round)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {/* The search applies on Enter and keeps the other filters (#497). */}
        <form role="search">
          <input
            type="search"
            name="q"
            aria-label={text.search}
            defaultValue={query}
            placeholder={text.searchPlaceholder}
            maxLength={SEARCH_MAX_LENGTH}
            autoComplete="off"
            className={field}
          />
          {sex && <input type="hidden" name="sexe" value={sex} />}
          {family && <input type="hidden" name="famille" value={family} />}
          {discipline && <input type="hidden" name="epreuve" value={discipline} />}
          {!availableOnly && <input type="hidden" name="libres" value="0" />}
          {participation && <input type="hidden" name="participation" value={participation} />}
          {inBudget && <input type="hidden" name="budget" value="1" />}
          {myBids && <input type="hidden" name="encheres" value="1" />}
          {sort !== DEFAULT_CATALOGUE_SORT && <input type="hidden" name="tri" value={sort} />}
        </form>
        <CatalogueFilters
          sort={{
            label: text.sortLabel,
            options: CATALOGUE_SORTS.map((t) => ({
              key: t,
              name: text.sorts[t],
              active: sort === t,
              href: href({ sort: t }),
            })),
          }}
          families={{
            label: text.familyLabel,
            chips: (league === "error" ? [] : league.rules.quotas).map(({ family: f }) => {
              const built = build?.families.find((b) => b.family === f);
              return {
                key: f,
                name: text.familyCount(
                  built ? familyWords(built).chip : text.families[f],
                  view === "error" ? 0 : view.familyCounts[f],
                ),
                active: family === f,
                href: href({ family: family === f ? null : f }),
              };
            }),
          }}
          disciplines={{
            label: text.disciplineLabel,
            chips:
              view === "error"
                ? []
                : view.disciplines.map((d) => ({
                    key: d,
                    name: d,
                    active: discipline === d,
                    href: href({ discipline: discipline === d ? null : d }),
                  })),
          }}
          sexes={{
            label: text.sexLabel,
            chips: MANAGER_SEXES.map((s) => ({
              key: s,
              name: text.sexShort[s],
              active: sex === s,
              href: href({ sex: sex === s ? null : s }),
            })),
          }}
          participation={{
            label: text.participationLabel,
            chips: [
              {
                key: "all",
                name: text.participationFilters.all,
                active: participation === null,
                href: href({ participation: null }),
              },
              ...PARTICIPATION_FILTERS.map((p) => ({
                key: p,
                name: text.participationFilters[p],
                active: participation === p,
                href: href({ participation: participation === p ? null : p }),
              })),
            ],
          }}
          toggles={{
            label: text.filters,
            chips: [
              ...(mine !== "error" && mine.mercatoOpen && !mine.mercatoDone
                ? [
                    {
                      key: "budget",
                      name: text.inBudget,
                      active: inBudget,
                      href: href({ inBudget: !inBudget }),
                    },
                  ]
                : []),
              {
                key: "available",
                name: text.availableOnly,
                active: availableOnly,
                href: href({ availableOnly: !availableOnly }),
              },
              ...(mine !== "error" && (mine.mercatoOpen || mine.mercatoClosed)
                ? [
                    {
                      key: "bids",
                      name: text.bidsOnly,
                      active: myBids,
                      href: href({ myBids: !myBids }),
                    },
                  ]
                : []),
            ],
          }}
          clear={
            filtered
              ? {
                  name: text.clearFilters,
                  href: `/manager/${id}/catalogue${sort !== DEFAULT_CATALOGUE_SORT ? `?tri=${sort}` : ""}`,
                }
              : null
          }
        />

        {view === "error" ? (
          <ErrorNotice
            retryHref={`/manager/${id}/catalogue`}
            message={messages.errors.CATALOGUE_UNAVAILABLE}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <p role="status" className="text-sm font-semibold text-muted-foreground">
                {text.found(view.total)}
              </p>
              {readIn !== null && game && (
                <p className="text-sm text-muted-foreground">
                  {text.participationSeason(season, seasonName(game.currentSeason))}
                </p>
              )}
            </div>
            {view.total === 0 ? (
              <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
                {filtered ? text.empty : text.emptyCatalogue}
              </p>
            ) : (
              <>
                <ul aria-label={text.title} className="flex flex-col">
                  {view.rows.map((athlete) => (
                    <li key={athlete.athleteId}>
                      <CatalogueCard
                        athlete={athlete}
                        href={athleteHref(athlete.slug, pageHref(view.page))}
                        season={season}
                      >
                        {drafted && mine !== "error" && athlete.available && (
                          <BidForm
                            leagueId={id}
                            athleteId={athlete.athleteId}
                            name={athlete.name}
                            price={athlete.price}
                            current={draftOf.get(athlete.athleteId) ?? null}
                            credits={
                              mine.budget -
                              mine.spent -
                              drafted.reserved +
                              (draftOf.get(athlete.athleteId) ?? 0)
                            }
                            draft
                          />
                        )}
                        {mine !== "error" &&
                          mine.mercatoOpen &&
                          !mine.mercatoDone &&
                          !mine.round?.done &&
                          athlete.available && (
                            <BidForm
                              leagueId={id}
                              athleteId={athlete.athleteId}
                              name={athlete.name}
                              price={athlete.price}
                              current={bidOf.get(athlete.athleteId) ?? null}
                              credits={mine.available + (bidOf.get(athlete.athleteId) ?? 0)}
                            />
                          )}
                      </CatalogueCard>
                    </li>
                  ))}
                </ul>
                <p className="text-[13px] text-game-ink-soft">{messages.markLegend}</p>
              </>
            )}
            {view.pageCount > 1 && (
              <nav className="flex items-center justify-between gap-2 text-sm font-semibold">
                {view.page > 1 ? (
                  <Link
                    href={pageHref(view.page - 1)}
                    className="inline-flex min-h-11 items-center"
                  >
                    {text.previous}
                  </Link>
                ) : (
                  <span />
                )}
                <span>{text.page(view.page, view.pageCount)}</span>
                {view.page < view.pageCount ? (
                  <Link
                    href={pageHref(view.page + 1)}
                    className="inline-flex min-h-11 items-center"
                  >
                    {text.next}
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </>
        )}
        {/* Under the catalogue, like the team card: the first athlete stays in view on a phone
            (#497); each card says what it holds in the draft. */}
        {drafted && mine !== "error" && (
          <DraftPanel
            leagueId={id}
            draft={drafted}
            budget={mine.budget - mine.spent}
            stage="before"
          />
        )}
        {/* Under the catalogue: the first athlete stays in view on a phone (#497). */}
        {build && team !== "error" && !team.mercatoClosed && mine !== "error" && (
          <TeamBuildCard build={build} left={mine.available} />
        )}
      </div>
    </main>
  );
}
