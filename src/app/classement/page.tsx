import Link from "next/link";

import { getClubMinPlayers } from "@/application/club-ranking-settings";
import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import { countFamilyPlayers } from "@/application/family-ranking";
import type { League } from "@/application/leagues";
import { listEvents } from "@/application/list-events";
import { getPlayerDetails } from "@/application/player-details";
import {
  getClubStandings,
  getFamilyRankingPage,
  getGeneralRankingPage,
  RANKING_PAGE_SIZE,
  type GeneralRankingPage,
} from "@/application/ranking-page";
import {
  getLeagueRanking,
  getMyLeaguePlaces,
  getTonightRanking,
  type RankingRow,
} from "@/application/rankings";
import { ErrorNotice } from "@/components/error-notice";
import { ClubRanking } from "@/components/leaderboard/club-ranking";
import { CompetitionSheet } from "@/components/leaderboard/competition-sheet";
import { FamilyNotEnough } from "@/components/leaderboard/family-not-enough";
import { CHOOSE_DISCIPLINE_HREF, FamilyReminder } from "@/components/leaderboard/family-reminder";
import { Leaderboard } from "@/components/leaderboard/leaderboard";
import { MyPlaceCard } from "@/components/leaderboard/my-place-card";
import { OtherFamilySheet } from "@/components/leaderboard/other-family-sheet";
import { Podium } from "@/components/leaderboard/podium";
import {
  ALL_PLAYERS,
  RANKING_VIEWS,
  rankingHref,
  type RankingView,
} from "@/components/leaderboard/ranking-href";
import { RankingPages } from "@/components/leaderboard/ranking-pages";
import { RankingRace } from "@/components/leaderboard/ranking-race";
import { LeagueSelector } from "@/components/leaderboard/league-selector";
import { ScopeChips, type ScopeChip } from "@/components/leaderboard/scope-chips";
import { NotPlayedSeason, SeasonPicker } from "@/components/leaderboard/season-picker";
import { InviteBanner } from "@/components/leagues/invite-banner";
import { ChevronRight, Mic } from "@/components/game/icons";
import { Bib } from "@/components/game/bib";
import { PAGE_TITLE } from "@/components/game/section-title";
import { buttonVariants } from "@/components/ui/button";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import { ANIMALS, BAND_ORDER, type Animal } from "@/domain/band";
import { competitionDay, rankingStart } from "@/domain/competition";
import { animalsOfDisciplines } from "@/domain/family-ranking";
import { placeOf, previousCompetitionSlugs, rankingCompetitions } from "@/domain/ranking";
import { ALL_SEASONS, competitionSeason, seasonName } from "@/domain/season";
import {
  createSupabaseDisciplineRepository,
  createSupabaseFamilyRankingRepository,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabasePlayerDetailsRepository,
  createSupabaseEveningRankingRepository,
  createSupabaseRankingPageRepository,
  createSupabaseClubRankingSettingsRepository,
} from "@/infra";

import {
  competitionsOfSeason,
  currentCompetitionDay,
  currentDay,
  loadCompetitions,
  loadMyLeagues,
  loadSeasonCutover,
  chosenRankingSeason,
} from "../competition";
import { messages } from "../messages.fr";
import { paramText } from "../search-params";
import { logReadFailure, readOr } from "../read-or";
import { getCurrentUser, getSessionClient } from "../session";
import { publicEventReader, publicRankingPages } from "../public-data";
import { playerRanking } from "../player-ranking";
import { withPseudoReports } from "../pseudo-reports";
import { mySeasonElsewhere, playerRankingSeason } from "../season-places";
import { mySeasonPlacesAction } from "../season-places-action";

/**
 * The rankings tab (#551, #661): the views as tabs, « Ma ligue » first (the player's first league,
 * another one from the scope sheet), « Ce soir » (points of tonight's finals in one of the player's
 * leagues or for all, or of the last evening on a day without finals, #1132; hidden before the
 * first competition) and « Général » (the whole athletics season, #1225, one competition with ?competition=, or the
 * clubs with ?clubs=1, #1132, or the players of a family of the band who agreed with ?famille=, #1342),
 * a page at a time (?page=, #1854) with the player's own line. One scope button opens the sheet; « Ta place » heads the list.
 * A visitor sees « Général » alone, with a link to sign in (#573). Alone in a league, the player
 * is asked to invite friends instead of seeing a ranking of one (#710).
 */
async function RankingPage({
  searchParams,
}: {
  searchParams: Promise<{
    vue?: string | string[];
    ligue?: string | string[];
    competition?: string | string[];
    clubs?: string | string[];
    famille?: string | string[];
    page?: string | string[];
    /** The season of « Général » (#1963). */
    saison?: string | string[];
  }>;
}) {
  const query = await searchParams;
  // The player is read while the competitions are.
  const [{ coming, past }, user] = await Promise.all([loadCompetitions(), getCurrentUser()]);
  const all = [...coming, ...past].sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const start = rankingStart(all, currentDay());
  const views: readonly RankingView[] = user
    ? RANKING_VIEWS.filter((v) => v !== "soir" || !start)
    : ["general"];
  const view = views.find((v) => v === paramText(query.vue)) ?? views[0]!;
  // « Général », its clubs and « Ce soir » of all players add up the athletics season (#1225);
  // « Général » shows the season chosen in its picker, or the total of all seasons, kept in the
  // address, else the only season where the player has points (#1963).
  const {
    season,
    asked: saison,
    added,
    offered,
  } = view === "general"
    ? await playerRankingSeason(all, paramText(query.saison))
    : await chosenRankingSeason(all, undefined, { cumulative: true });
  const cumulative = saison === ALL_SEASONS;
  const ofSeason = await competitionsOfSeason(all, added);
  const clubs = view === "general" && paramText(query.clubs) === "1";
  // A family of the band (#1342): for a player only, the database lists its members to them.
  const famille: Animal | null =
    view === "general" && !clubs && user
      ? (ANIMALS.find((a) => a === paramText(query.famille)) ?? null)
      : null;
  // One competition at a time: those with finals only, never a Manager test season (#1339).
  const rankable = rankingCompetitions(all);
  const chosen =
    view === "general" && !clubs && !famille
      ? (rankable.find((c) => c.slug === paramText(query.competition)) ?? null)
      : null;

  const leagues = user ? await loadMyLeagues() : [];
  const asked = paramText(query.ligue);
  const league: League | null =
    view === "ligue" ? (leagues.find((l) => l.id === asked) ?? leagues[0] ?? null) : null;
  // « Ce soir » of one league, the first by default, or of all players (#1132).
  const tonightLeague: League | null =
    view === "soir" && asked !== ALL_PLAYERS
      ? (leagues.find((l) => l.id === asked) ?? leagues[0] ?? null)
      : null;
  const here = rankingHref(view, {
    ligue: view === "soir" ? (tonightLeague?.id ?? ALL_PLAYERS) : league?.id,
    competition: chosen?.slug,
    clubs,
    famille: famille ?? undefined,
    saison,
  });

  const today = currentCompetitionDay();
  const day = currentDay();
  const client = await getSessionClient();
  // A visitor sees « Général » alone: the score lines of the leagues and « Ce soir » are a player's.
  const ranking = playerRanking(client);
  // The general, family and club rankings come added up, a page at a time (#1854): a visitor's
  // from the shared cache, a player's with their session, to find their own line.
  const pages = user ? createSupabaseRankingPageRepository(client) : publicRankingPages();
  const pageAsked = Number(paramText(query.page) ?? "1");
  const leagueRanking = getLeagueRanking({
    ranking,
    leagues: createSupabaseLeagueRepository(client),
    jokers: createSupabaseLeagueJokerRepository(client),
  });
  // The moves compare with the ranking before the last finished competition of the scope (#661).
  const previousOf = (slugs: string[]) =>
    previousCompetitionSlugs(
      all.filter((c) => slugs.includes(c.slug)),
      day,
    );
  // Only the league shown is ranked: the chips of the others need no rank.
  const readLeagueRanking = async (): Promise<RankingRow[] | "error" | null> => {
    if (!league) return null;
    try {
      return await leagueRanking.execute({
        leagueId: league.id,
        competitionSlugs: league.competitionSlugs,
        families: league.families,
        competitionAddedAt: league.competitionAddedAt,
        previousSlugs: previousOf(league.competitionSlugs),
      });
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      return "error";
    }
  };
  // My place in each league for the selector's sheet, in « Ligues » and « Ce soir »: the
  // competitions are read once (#1385, #1435). They read every member's lines of every league,
  // long in a big league: the page does not wait for them, they are streamed to the sheet (#1953).
  const readPlaces = async (): Promise<Record<string, number>> => {
    if (view === "general" || !user || leagues.length === 0) return {};
    try {
      return await getMyLeaguePlaces({
        ranking,
        leagues: createSupabaseLeagueRepository(client),
        jokers: createSupabaseLeagueJokerRepository(client),
      }).execute({ userId: user.userId, leagues });
    } catch (error) {
      // Streamed after the page: a failure shows no place rather than breaking the page.
      if (error instanceof UseCaseError) logReadFailure("ranking league places", error);
      else console.error("read failed: ranking league places");
      return {};
    }
  };
  // Started now, read with the rankings, but not awaited.
  const places = readPlaces();
  const live = all.find((c) => c.startsOn <= today && c.endsOn >= today);
  // Finals scheduled tonight: « Ce soir » waits for their results rather than showing another day.
  const readFinalsToday = async () => {
    if (!live) return false;
    const events = await readOr(
      "ranking finals today",
      listEvents({ events: publicEventReader() }).execute({ competitionSlug: live.slug }),
      [],
    );
    return events.some((e) => competitionDay(e.startsAt) === today);
  };
  // « Ce soir »: the evening shown and whether finals are scheduled tonight (#1132).
  const readTonight = async () => {
    if (view !== "soir") return null;
    const finalsToday = await readFinalsToday();
    try {
      const tonight = await getTonightRanking({
        ranking,
        evenings: createSupabaseEveningRankingRepository(client),
        leagues: createSupabaseLeagueRepository(client),
        jokers: createSupabaseLeagueJokerRepository(client),
      }).execute({
        competitionSlugs: tonightLeague?.competitionSlugs ?? ofSeason.map((c) => c.slug),
        today,
        finalsToday,
        league: tonightLeague
          ? {
              leagueId: tonightLeague.id,
              families: tonightLeague.families,
              competitionAddedAt: tonightLeague.competitionAddedAt,
            }
          : undefined,
      });
      return { ...tonight, finalsToday };
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      return { day: today, rows: "error" as const, finalsToday };
    }
  };
  const readRows = async (): Promise<GeneralRankingPage | "error" | null> => {
    try {
      if (view === "general" && !clubs && !famille) {
        const slugs = chosen ? [chosen.slug] : ofSeason.map((c) => c.slug);
        return await getGeneralRankingPage({ pages }).execute({
          competitionSlugs: slugs,
          previousSlugs: previousOf(slugs),
          page: pageAsked,
          userId: user?.userId,
        });
      }
      return null;
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      return "error";
    }
  };
  // The clubs of the season (#386, #1132) and the player's validated club.
  const readClubs = async () => {
    if (!clubs) return null;
    try {
      const minPlayers = await getClubMinPlayers({
        clubSettings: createSupabaseClubRankingSettingsRepository(client),
      }).execute();
      const standings = await getClubStandings({ pages }).execute({
        competitionSlugs: ofSeason.map((c) => c.slug),
        userId: user?.userId,
        minPlayers,
      });
      return { standings, minPlayers };
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      return "error" as const;
    }
  };
  // The player's club, families and agreement, for « Général » (#1132, #1342).
  const readMine = async () => {
    if (view !== "general" || !user) return null;
    const [details, disciplines] = await Promise.all([
      readOr(
        "ranking my details",
        getPlayerDetails({ details: createSupabasePlayerDetailsRepository(client) }).execute({
          userId: user.userId,
        }),
        null,
      ),
      readOr(
        "ranking disciplines",
        listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
        [],
      ),
    ]);
    if (!details) return null;
    return {
      club: details.club?.validated ? details.club : null,
      animals: animalsOfDisciplines(details.disciplines, disciplines),
      agreed: details.familyRanking,
    };
  };
  const families = createSupabaseFamilyRankingRepository(client);
  // How many players agreed in each family: the sheet « Autre famille » shows them.
  const readFamilyCounts = async () =>
    view === "general" && user
      ? readOr("ranking family counts", countFamilyPlayers({ families }).execute(), null)
      : null;
  const readFamily = async () => {
    if (!famille) return null;
    const slugs = ofSeason.map((c) => c.slug);
    try {
      return await getFamilyRankingPage({ pages, families }).execute({
        animal: famille,
        competitionSlugs: slugs,
        previousSlugs: previousOf(slugs),
        page: pageAsked,
        userId: user?.userId,
      });
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      return "error" as const;
    }
  };
  // The rankings do not depend on each other: read together.
  const [leagueRows, generalRows, tonight, clubRows, mine, familyCounts, family] =
    await Promise.all([
      readLeagueRanking(),
      readRows(),
      readTonight(),
      readClubs(),
      readMine(),
      readFamilyCounts(),
      readFamily(),
    ]);
  const myClub = clubs && user ? (mine?.club ?? null) : undefined;
  // The page of « Général » or of a family shown (#1854).
  const general: GeneralRankingPage | null = famille
    ? family && family !== "error"
      ? family.ranking
      : null
    : generalRows === "error"
      ? null
      : generalRows;
  const otherRows: RankingRow[] | "error" | null =
    (famille ? family : generalRows) === "error" ? "error" : (general?.rows ?? null);
  const rows: RankingRow[] | "error" | null =
    view === "ligue" ? leagueRows : tonight ? tonight.rows : otherRows;
  const meId = user?.userId;
  const me = Array.isArray(rows) ? rows.find((p) => p.userId === meId) : undefined;
  const place = Array.isArray(rows) && !start ? placeOf(rows, meId, general?.players) : null;
  // A season the player did not play, on « Tous »: where their rank is, in another season (#1963).
  const elsewhere =
    view === "general" &&
    user &&
    !clubs &&
    !famille &&
    !chosen &&
    !cumulative &&
    !me &&
    Array.isArray(rows) &&
    rows.length > 0
      ? await mySeasonElsewhere(
          season,
          offered.map((o) => o.season),
        )
      : null;
  const text = messages.ranking;
  // A day without finals: the evening shown is an earlier one, or none yet (#1132).
  const evening = tonight?.day ?? null;
  const finalsTonight = tonight?.finalsToday ?? false;
  const noFinal = evening !== null && evening !== today;
  const noEvening = evening === today && Array.isArray(rows) && rows.length === 0;
  const seasonLabel = cumulative
    ? messages.seasonChoice.all
    : text.scope.season(seasonName(season));
  const players = general ? general.players : Array.isArray(rows) ? rows.length : null;
  const familyText = messages.familyRanking;
  const familyName = (animal: Animal) =>
    familyText.name(messages.band.animals[animal], messages.band.families[animal]);
  const context =
    famille && family && family !== "error"
      ? familyText.context(
          familyName(famille),
          family.players,
          cumulative
            ? messages.seasonChoice.allScope
            : messages.seasonChoice.scope(seasonName(season)),
        )
      : view === "soir"
        ? noFinal
          ? text.noFinal(evening)
          : text.scope.tonight(tonightLeague?.name ?? live?.name ?? null, today)
        : clubs
          ? text.context.clubs(seasonLabel.toLowerCase())
          : view === "ligue"
            ? league
              ? text.context.league(league.name, league.memberCount)
              : text.context.noLeague
            : text.context.general(chosen?.name ?? seasonLabel.toLowerCase(), players);
  const myAnimals = mine?.animals ?? [];
  const chipAnimals =
    famille && !myAnimals.includes(famille)
      ? BAND_ORDER.filter((a) => a === famille || myAnimals.includes(a))
      : myAnimals;
  // « Ligues » and « Ce soir » pick their league with the same selector (#1385, #1435); « Général »
  // its scope with chips: Tous, the player's families, Clubs, then two sheets (#1342, #1435).
  const chips: ScopeChip[] =
    view === "general"
      ? [
          {
            id: "season",
            label: text.chips.all,
            href: rankingHref("general", { saison }),
            selected: !chosen && !clubs && !famille,
          },
          // The player's families, and the one chosen in « Autre famille » (#1342).
          ...chipAnimals.map((animal) => ({
            id: `famille-${animal}`,
            label: messages.band.families[animal],
            animal,
            href: rankingHref("general", { famille: animal, saison }),
            selected: animal === famille,
          })),
          {
            id: "clubs",
            label: text.chips.clubs,
            href: rankingHref("general", { clubs: true, saison }),
            selected: clubs,
          },
        ]
      : [];
  // The competitions with finals, the most recent first, in their sheet: one season at a time,
  // a search reaches all of them (#1435, #2047).
  const cutover = await loadSeasonCutover();
  const rankableCompetitions = rankable.map((c) => ({
    slug: c.slug,
    name: c.name,
    season: competitionSeason(c, cutover),
    href: rankingHref("general", { competition: c.slug, saison: competitionSeason(c, cutover) }),
  }));
  // The league shown in « Ligues » or « Ce soir » stays the one shown in the other (#1435).
  const shownLeague = view === "ligue" ? league : view === "soir" ? tonightLeague : null;
  const tabHref = (v: RankingView) =>
    v !== "general" && v !== view && shownLeague
      ? rankingHref(v, { ligue: shownLeague.id })
      : rankingHref(v);
  const selectable = (target: "ligue" | "soir") =>
    leagues.map((l) => ({
      id: l.id,
      name: l.name,
      memberCount: l.memberCount,
      isPublic: l.isPublic,
      href: rankingHref(target, { ligue: l.id }),
    }));
  const namedInUrl =
    asked !== undefined && (asked === ALL_PLAYERS || leagues.some((l) => l.id === asked));
  // The other families, in the sheet « Autre famille », with how many players agreed (#1342).
  const otherFamilies = familyCounts
    ? BAND_ORDER.filter((a) => !chipAnimals.includes(a)).map((animal) => ({
        animal,
        players: familyCounts[animal],
        href: rankingHref("general", { famille: animal, saison }),
      }))
    : [];
  // The podium takes the first three with points, on the first page; the list goes on after them.
  const firstPage = !general || general.page === 1;
  const podiumCount =
    Array.isArray(rows) && firstPage ? rows.slice(0, 3).filter((r) => r.points > 0).length : 0;
  const pageHref = (page: number) =>
    rankingHref("general", {
      competition: chosen?.slug,
      famille: famille ?? undefined,
      saison,
      page,
    });
  // The seasons of « Général », each in the same scope (a competition belongs to one season).
  const seasonOptions = offered.map((o) => ({
    ...o,
    href: rankingHref("general", { clubs, famille: famille ?? undefined, saison: o.season }),
  }));

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <header className="px-4 pt-5">
        <div className="mx-auto flex max-w-md items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className={`${PAGE_TITLE} text-4xl [overflow-wrap:anywhere]`}>{text.title}</h1>
            {view === "general" ? (
              <div className="mt-2">
                <SeasonPicker
                  seasons={seasonOptions}
                  shown={cumulative ? ALL_SEASONS : season}
                  places={user ? mySeasonPlacesAction : undefined}
                  all={{
                    href: rankingHref("general", {
                      clubs,
                      famille: famille ?? undefined,
                      saison: ALL_SEASONS,
                    }),
                  }}
                />
              </div>
            ) : (
              <p className="mt-1 text-sm text-game-ink-soft">{seasonName(season)}</p>
            )}
          </div>
          {/* My place on a white bib, once I have one (#1488). */}
          {place && me && (
            <p className="flex shrink-0 items-center gap-2 text-sm text-game-ink-soft">
              <Bib number={text.place.rank(place.rank)} tone="plain" size="md" />
              <span className="sr-only">{text.place.title}</span>
            </p>
          )}
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-4">
        <ViewTabs
          label={text.viewLabel}
          tabs={views.map((v) => ({ id: v, label: text.view[v], href: tabHref(v) }))}
          selected={view}
          idPrefix="vue"
          panelId="classement-vue"
          tone="game"
        />
        <div
          id="classement-vue"
          {...tabPanelProps(views.length, "vue", view)}
          className="flex flex-col gap-4"
        >
          {view === "ligue" && league && (
            <LeagueSelector
              leagues={selectable("ligue")}
              selectedId={league.id}
              namedInUrl={namedInUrl}
              createHref="/ligues"
              places={places}
            />
          )}
          {view === "soir" && leagues.length > 0 && (
            <LeagueSelector
              leagues={selectable("soir")}
              selectedId={tonightLeague?.id ?? null}
              namedInUrl={namedInUrl}
              createHref="/ligues"
              places={places}
              everyone={{
                href: rankingHref("soir", { ligue: ALL_PLAYERS }),
                selected: !tonightLeague,
              }}
            />
          )}
          {view === "ligue" && !league && (
            <ScopeChips chips={[]} extra={{ label: text.chips.createOrJoin, href: "/ligues" }} />
          )}
          {view === "general" && (
            <ScopeChips
              chips={chips}
              wrap
              trailing={[
                ...(user && otherFamilies.length > 0
                  ? [<OtherFamilySheet key="families" families={otherFamilies} />]
                  : []),
                <CompetitionSheet
                  key="competition"
                  competitions={rankableCompetitions}
                  preferredSeason={cumulative ? null : season}
                  chosen={chosen}
                />,
              ]}
            />
          )}
          <p className="text-sm font-semibold text-muted-foreground [overflow-wrap:anywhere]">
            {context}
          </p>
          {/* No family ticked: a word to tick one, and be ranked with one's own (#1342). */}
          {view === "general" && !clubs && mine && mine.animals.length === 0 && <FamilyReminder />}

          {start && (
            <section className="flex flex-col gap-3 rounded-card bg-brand p-4 text-brand-foreground">
              <p className="font-game text-lg font-black">
                {text.starts(start.startsOn, start.days)}
              </p>
              <Link href="/competitions" className={`${buttonVariants()} w-full`}>
                {text.firstPodiums}
              </Link>
            </section>
          )}

          {clubs ? (
            clubRows === "error" ? (
              <ErrorNotice retryHref={here} message={messages.errors.RANKING_UNAVAILABLE} />
            ) : (
              clubRows && (
                <ClubRanking
                  clubs={clubRows.standings}
                  minPlayers={clubRows.minPlayers}
                  myClub={myClub}
                  meId={meId}
                />
              )
            )
          ) : view === "ligue" && !league ? (
            <div className="flex flex-col gap-3 rounded-card bg-muted p-4 text-sm text-muted-foreground">
              <p>
                <strong className="block text-foreground">{messages.leagues.emptyTitle}</strong>
                {messages.leagues.emptyText}
              </p>
              <Link href="/ligues/creer" className={`${buttonVariants()} w-full`}>
                {messages.leagues.create}
              </Link>
              <Link
                href="/ligues/rejoindre"
                className={`${buttonVariants({ variant: "outline" })} w-full`}
              >
                {messages.leagues.join}
              </Link>
            </div>
          ) : league && league.memberCount <= 1 ? (
            // Alone in the league: no ranking of one, bring friends in first (#710).
            <InviteBanner
              code={league.inviteCode}
              leagueName={league.name}
              isPublic={league.isPublic}
            />
          ) : rows === "error" ? (
            <ErrorNotice retryHref={here} message={messages.errors.RANKING_UNAVAILABLE} />
          ) : famille && family && family !== "error" && family.ranking === null ? (
            // Too few players agreed in the family: no ranking yet, bring the club in (#1342).
            <FamilyNotEnough animal={famille} players={family.players} />
          ) : rows === null ? null : start ? (
            // Before the first competition: the members of the league at 0, under the banner.
            rows.length > 0 && <Leaderboard rows={rows} meId={meId} retryHref={here} />
          ) : noEvening ? (
            // Finals tonight, results to come; or no evening with points yet.
            <section className="flex flex-col gap-2 rounded-card bg-game-card p-4 ring-1 ring-game-line">
              <h2 className={`${PAGE_TITLE} text-2xl`}>{text.race.tonightTitle}</h2>
              <p className="text-game-ink-soft">
                {finalsTonight ? text.tonightEmpty : text.noFinal(null)}
              </p>
            </section>
          ) : (
            <>
              {place && view === "general" && (
                <MyPlaceCard
                  place={place}
                  title={
                    famille
                      ? familyText.placeTitle(
                          familyText.plural[famille],
                          messages.band.families[famille],
                        )
                      : undefined
                  }
                />
              )}
              {view === "general" ? (
                <>
                  {firstPage && <Podium rows={rows} meId={meId} total={general?.players} />}
                  {elsewhere && (
                    <NotPlayedSeason
                      shown={season}
                      elsewhere={{
                        ...elsewhere,
                        href: rankingHref("general", { saison: elsewhere.season }),
                      }}
                    />
                  )}
                  <Leaderboard
                    rows={general?.listed ?? rows}
                    meId={meId}
                    retryHref={here}
                    total={general?.players}
                    skip={podiumCount}
                  />
                  {general && general.pages > 1 && (
                    <RankingPages
                      page={general.page}
                      pages={general.pages}
                      players={general.players}
                      size={RANKING_PAGE_SIZE}
                      hrefOf={pageHref}
                    />
                  )}
                </>
              ) : (
                // « Ligues » and « Ce soir »: the race on the tartan (#1488); a league puts its
                // first three on the podium, and the race goes on after them (#2584).
                <>
                  {view === "ligue" && <Podium rows={rows} meId={meId} />}
                  <RankingRace
                    rows={rows}
                    meId={meId}
                    skip={view === "ligue" ? podiumCount : 0}
                    tonight={view === "soir"}
                    cut={view === "soir" && tonightLeague === null}
                    lantern={view === "ligue" || tonightLeague !== null}
                    title={view === "soir" ? text.race.tonightTitle : text.race.title}
                  />
                  {place && (
                    <p className="text-game-ink-soft">
                      {place.ahead
                        ? text.race.ahead(
                            rows.find((r) => r.rank === place.ahead!.rank)?.pseudo ?? "",
                            place.ahead.gap,
                          )
                        : text.race.lead}
                    </p>
                  )}
                </>
              )}
              {!user ? (
                <section className="flex flex-col gap-3 rounded-card bg-game-card p-4 ring-1 ring-game-line">
                  <p>{text.visitor}</p>
                  <Link
                    href={`/connexion?next=${encodeURIComponent(here)}`}
                    className={`${buttonVariants()} w-full`}
                  >
                    {messages.account.signIn}
                  </Link>
                </section>
              ) : (
                !me &&
                !elsewhere &&
                rows.length > 0 &&
                (famille && !(mine?.agreed && mine.animals.includes(famille)) ? (
                  // Not in this family's ranking: tick the discipline and agree (#1342).
                  <p className="flex flex-col gap-1 rounded-card bg-muted p-4 text-sm text-muted-foreground">
                    {familyText.notIn}
                    <Link
                      href={CHOOSE_DISCIPLINE_HREF}
                      className="inline-flex min-h-11 items-center self-start font-bold text-primary underline underline-offset-4"
                    >
                      {familyText.reminderLink}
                    </Link>
                  </p>
                ) : (
                  <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
                    {view === "soir" ? text.notRankedTonight : text.notRanked}
                  </p>
                ))
              )}
              {user && !me && !elsewhere && view === "general" && (
                <Link href="/competitions" className={`${buttonVariants()} w-full`}>
                  {text.predict}
                </Link>
              )}
            </>
          )}
          {/* « Battez FrenchTrack » (#674): its own season ranking. */}
          {user && view === "general" && (
            <Link
              href="/classement/frenchtrack"
              className="flex min-h-14 items-center gap-3 rounded-card bg-game-action px-4 py-3 text-white shadow-[0_4px_0_var(--game-action-shadow)] focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
            >
              <Mic className="size-6 shrink-0" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={`${PAGE_TITLE} text-xl`}>{text.challenge}</span>
                <span className="text-sm">{text.challengeHint}</span>
              </span>
              <ChevronRight className="size-4 shrink-0" />
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}

export default withPseudoReports(RankingPage);
