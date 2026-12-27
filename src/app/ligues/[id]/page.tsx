import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getLeagueEventResult, type LeagueCounting } from "@/application/league-event-result";
import { getLeagueJokerChoice, getMyLeagueJokers } from "@/application/league-jokers";
import { getLeagueFeed } from "@/application/league-moments";
import { getLeague, listPredictionLeagues } from "@/application/leagues";
import { getMomentReactions } from "@/application/moment-reactions";
import { departureOf, getLeagueStanding } from "@/application/rankings";
import { ErrorNotice } from "@/components/error-notice";
import {
  AddLeagueCompetitionForm,
  ChangeLeagueCodeForm,
  LeaveLeagueForm,
  RemoveMemberForm,
  ReportLeagueForm,
} from "@/components/leagues/league-forms";
import { FamilyBadge } from "@/components/leagues/family-badge";
import { CompetitionPicker, type CompetitionChoice } from "@/components/leagues/competition-picker";
import { LeagueCompetitions } from "@/components/leagues/league-competitions";
import { LatestResult } from "@/components/leagues/latest-result";
import { LeagueEventList, type LeagueEventItem } from "@/components/leagues/league-event-list";
import { LeagueFeed } from "@/components/leagues/league-feed";
import { InviteBanner } from "@/components/leagues/invite-banner";
import { LeagueClosureForm } from "@/components/leagues/league-closure";
import { ClosedBanner, FinalPodium, NewSeasonCard } from "@/components/leagues/league-season";
import { SeasonPicker, SeasonWithoutPoints } from "@/components/leaderboard/season-picker";
import { LeagueHeader } from "@/components/leagues/league-header";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { JokerOffer } from "@/components/leagues/joker-choice";
import { LeagueJokerGrid } from "@/components/leagues/league-joker-grid";
import { PlayedJokers, type PlayedJoker } from "@/components/leagues/league-jokers";
import { LeaguePronos, type PronoFinal } from "@/components/leagues/league-pronos";
import { LeagueRanking } from "@/components/leagues/league-ranking";
import { LeagueCreated } from "@/components/leagues/league-created";
import { ShareInvite } from "@/components/leagues/share-invite";
import { Bib } from "@/components/game/bib";
import { PAGE_TITLE } from "@/components/game/section-title";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import type { MyEventState } from "@/components/events/event-card";
import { isOpenToLeagues } from "@/domain/league";
import { jokerValuesOf } from "@/domain/joker-values";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import {
  closedLeagueAction,
  currentLeagueSeason,
  leagueSeasons,
  leagueSlugsOfSeason,
  openingLeagueSeason,
} from "@/domain/league-season";
import {
  displayedSeason,
  competitionSeason,
  scoredSeasons,
  seasonAsked,
  seasonName,
  seasonOf,
  seasonOver,
  seasonState,
} from "@/domain/season";
import { addableFamilies } from "@/domain/league-families";
import { leagueProgress } from "@/domain/league-list";
import {
  competitionGroups,
  leaguePronos,
  leagueTabOf,
  LEAGUE_TABS,
  nearestEvening,
  nowCompetitions,
  toPlayCount,
} from "@/domain/league-pronos";
import { createSupabaseRevealRepository } from "@/infra";

import { currentCompetitionDay, loadCompetitions, loadSeasonCutover } from "../../competition";
import { loadMyEventStates } from "../../event-cards";
import { messages } from "../../messages.fr";
import { publicEventReader } from "../../public-data";
import { loadScale } from "../../scale";
import { getSessionClient } from "../../session";
import { leaguePorts, loadLeagueEvents, runsLeague } from "../data";
import {
  reactToMomentAction,
  reportMomentReactionAction,
  sendMomentMessageAction,
} from "./reaction-actions";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withPseudoReports } from "../../pseudo-reports";
import { withSuspension } from "../../suspension";

/** Views reached from « Plus sur la ligue » under the ranking (#1447): no longer in the bar. */
const VIEWS = ["fil", "membres", "inviter"] as const;
type View = (typeof VIEWS)[number];
/** The events shown in « À pronostiquer » before « Voir les N autres » (#1447). */
const EVENING_MAX = 5;
/** A confirmation in the game direction: green on the card, readable in both themes. */
const STATUS =
  "rounded-2xl bg-game-win/20 px-3.5 py-3 text-sm font-semibold text-game-win-text ring-1 ring-game-win/40";

async function load(
  id: string,
  ports: Awaited<ReturnType<typeof leaguePorts>>,
  asked: string | undefined,
) {
  try {
    const found = await getLeague(ports).execute({ leagueId: id });
    // The ranking is read by athletics season (#1201): only the competitions of the season shown.
    const [{ coming, past }, cutover] = await Promise.all([
      loadCompetitions(),
      loadSeasonCutover(),
    ]);
    const today = currentCompetitionDay();
    const counted = [...coming, ...past].filter((c) =>
      found.league.competitionSlugs.includes(c.slug),
    );
    const seasons = leagueSeasons(counted, cutover);
    const current = currentLeagueSeason(counted, today, cutover);
    // The season asked in the address, among the league's only (#1963); else the one with points.
    const season = seasonAsked(asked, seasons) ?? openingLeagueSeason(counted, today, cutover);
    const seasonSlugs = leagueSlugsOfSeason(found.league, counted, season, cutover);
    const { rows: ranking, mine: myPoints } = await getLeagueStanding(ports).execute({
      leagueId: id,
      competitionSlugs: seasonSlugs,
      families: found.league.families,
      competitionAddedAt: found.league.competitionAddedAt,
      today: currentCompetitionDay(),
      userId: ports.userId,
    });
    // A league limited to families lists its events, the others greyed « Hors ligue » (#613);
    // every league lists its finals closed or finished, each opening its result (#1155).
    const families = found.league.families ?? [];
    // Every final of the league for « Pronos » and « À jouer » (#1447), those of the season shown
    // for the ranking side.
    const allEvents = await loadLeagueEvents({
      competitionSlugs: found.league.competitionSlugs,
      families,
    });
    const events = allEvents.filter((e) => seasonSlugs.includes(e.competitionSlug));
    return {
      ...found,
      ranking,
      myPoints,
      events,
      allEvents,
      seasons,
      current,
      season,
      cutover,
      today,
    };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "LEAGUE_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

/**
 * Whether the creator may still change the league's jokers, and the jokers the admin turned on
 * since, offered to swap a card (#2043); nothing when unreadable.
 */
async function loadJokerChoice(
  leagueId: string,
  ports: Awaited<ReturnType<typeof leaguePorts>>,
): Promise<{ editable: boolean; offered: PredictionJoker[] }> {
  try {
    const { editable, offered } = await getLeagueJokerChoice(ports).execute({ leagueId });
    return { editable, offered };
  } catch (error) {
    if (error instanceof UseCaseError) return { editable: false, offered: [] };
    throw error;
  }
}

/**
 * My jokers in the league (#1090): the ones left and the ones played, each with its event; null
 * when they cannot be read, or when the league has none.
 */
async function loadMyJokers(
  leagueId: string,
  competitionSlugs: string[],
  ports: Awaited<ReturnType<typeof leaguePorts>>,
) {
  try {
    const hand = await getMyLeagueJokers(ports).execute({ leagueId, userId: ports.userId });
    if (hand.remaining.length === 0 && hand.used.length === 0) return null;
    const events =
      hand.used.length > 0
        ? (
            await Promise.all(
              competitionSlugs.map((slug) => publicEventReader().listByCompetition(slug)),
            )
          ).flat()
        : [];
    const used = hand.used.map((play): PlayedJoker => {
      const event = events.find((e) => e.id === play.eventId);
      return {
        joker: play.joker,
        event: event
          ? {
              name: messages.events.name(event.discipline, event.gender),
              href: `/epreuves/${event.slug}`,
            }
          : null,
      };
    });
    // The joker on each event (« Pronos »), and the league's jokers in the catalogue order.
    const onEvent = new Map(hand.used.map((play) => [play.eventId, play.joker]));
    const played = new Set(hand.used.map((play) => play.joker));
    const all = PREDICTION_JOKERS.filter((j) => played.has(j) || hand.remaining.includes(j)).map(
      (joker) => ({ joker, played: played.has(joker) }),
    );
    return { remaining: hand.remaining, used, onEvent, all };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/**
 * My podiums in the competitions given, by event id (#1447): the « Pronos » tab and « À jouer »;
 * empty when they cannot be read.
 */
async function loadMyPodiums(userId: string, competitionSlugs: string[]) {
  const states = await Promise.all(
    competitionSlugs.map((slug) =>
      loadMyEventStates(userId, slug).catch((error) => {
        if (error instanceof UseCaseError) return new Map<string, MyEventState>();
        throw error;
      }),
    ),
  );
  return new Map(states.flatMap((state) => [...state]));
}

/** Where each of my open podiums counts besides this league (#1447); empty when unreadable. */
async function loadOtherLeagues(
  ports: Awaited<ReturnType<typeof leaguePorts>>,
  events: { id: string; competitionSlug: string }[],
) {
  try {
    return await listPredictionLeagues(ports).execute({ userId: ports.userId, events });
  } catch (error) {
    if (error instanceof UseCaseError) return {};
    throw error;
  }
}

/**
 * « Dernier résultat » (#1155): the last finished final that counts in the league, its first in
 * the league, my place and the perfect podiums; null when none, or when it cannot be read.
 */
async function loadLatestResult(
  leagueId: string,
  league: LeagueCounting,
  events: LeagueEventItem[],
  ports: Awaited<ReturnType<typeof leaguePorts>>,
) {
  const latest = events.findLast((e) => e.counts && e.phase === "finished");
  if (!latest) return null;
  try {
    const { lines } = await getLeagueEventResult({
      reveal: createSupabaseRevealRepository(await getSessionClient()),
      leagues: ports.leagues,
      jokers: ports.jokers,
      ranking: ports.ranking,
    }).execute({ leagueId, eventId: latest.id, league });
    const scored = lines.filter((l) => l.rank !== null && l.points !== null);
    const first = scored[0];
    const mine = scored.find((l) => l.userId === ports.userId);
    return {
      eventName: latest.name,
      href: `/ligues/${leagueId}/epreuves/${latest.slug}`,
      winner: first ? { pseudo: first.pseudo, points: first.points! } : null,
      mine: mine ? { rank: mine.rank!, points: mine.points! } : null,
      perfect: scored.filter((l) => l.score?.reasons.some((r) => r.kind === "perfect_podium"))
        .length,
    };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

async function LeaguePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    /** « classement », « pronos », « jokers » (#1447), or a view under the ranking. */
    onglet?: string;
    /** The competition of « Pronos » (#1447); absent: « Tout ce qui se joue maintenant ». */
    competition?: string;
    nouvelle?: string;
    /** « 1 »: the player just joined (#1256). */
    bienvenue?: string;
    ajoutee?: string;
    /** The member the creator just removed (#1202). */
    retire?: string;
    /** « nouveau »: the creator just changed the invite code (#1202). */
    code?: string;
    /** The season shown, by its year (#1201). */
    saison?: string;
    /** « 1 »: the admin just closed the league (#1201). */
    cloturee?: string;
  }>;
}) {
  const { id } = await params;
  // A league id is a UUID: anything else cannot be a league.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const query = await searchParams;
  const view: View | null = VIEWS.find((v) => v === query.onglet) ?? null;
  const ports = await leaguePorts(`/ligues/${id}`);
  const [loaded, competitions, feed] = await Promise.all([
    load(id, ports, query.saison),
    loadCompetitions(),
    // The feed and its reactions are read only on its view (#671, #672).
    view === "fil"
      ? Promise.all([
          getLeagueFeed(ports).execute({ leagueId: id }),
          getMomentReactions(ports).execute({ leagueId: id }),
        ]).catch(() => "error" as const)
      : null,
  ]);

  if (loaded === "error") {
    return (
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-8">
        <ErrorNotice retryHref={`/ligues/${id}`} message={messages.errors.LEAGUES_UNAVAILABLE} />
      </main>
    );
  }

  const {
    league,
    members,
    ranking,
    myPoints,
    events,
    allEvents,
    seasons,
    current,
    season,
    cutover,
    today,
  } = loaded;
  const now = new Date();
  const known = [...competitions.coming, ...competitions.past];
  const counted = known.filter((c) => league.competitionSlugs.includes(c.slug));
  const seasonCompetitions = counted.filter((c) => competitionSeason(c, cutover) === season);

  // My podiums where a final is still open or under way: « À jouer », « Pronos » (#1447).
  const pending = [
    ...new Set(
      allEvents
        .filter((e) => e.phase !== "finished" && e.phase !== "cancelled")
        .map((e) => e.competitionSlug),
    ),
  ].filter(Boolean);
  const podiums = await loadMyPodiums(ports.userId, pending);
  const finals = allEvents;
  const predicted = new Set(podiums.keys());
  const toPlay = toPlayCount(finals, predicted, now, league.closedAt !== undefined);
  // The tab in the URL; a link back from the season, a closure or a join opens the ranking.
  const asked =
    query.onglet ??
    (query.saison || query.cloturee || query.ajoutee || query.bienvenue ? "classement" : undefined);
  const tab = view ? "classement" : leagueTabOf(asked, toPlay);

  const [jokers, latest] = await Promise.all([
    tab === "classement" ? null : loadMyJokers(id, league.competitionSlugs, ports),
    tab === "classement" && !view ? loadLatestResult(id, league, events, ports) : null,
  ]);

  const isOwner = league.ownerId === ports.userId;
  // Removes, hands over, deletes: not the player who created the official league (#2673).
  const runs = view === "membres" && (await runsLeague(league, ports.userId));
  // The creator changes the jokers until the first lock (#2043); the members see the same cards.
  // A joker the admin turned on since is offered to the creator, on every tab.
  const jokerChoice =
    isOwner && !league.isPublic && view === null
      ? await loadJokerChoice(id, ports)
      : { editable: false, offered: [] };
  const jokersEditable = tab === "jokers" && jokerChoice.editable;
  // Right after the creation (#1617): the code on a bib, its own screen.
  if (query.nouvelle === "1" && isOwner) {
    return (
      <LeagueCreated
        leagueId={id}
        name={league.name}
        code={league.inviteCode}
        isPublic={league.isPublic}
      />
    );
  }
  const families = league.families ?? [];
  const canAddFamily = isOwner && addableFamilies(families).length > 0;
  // Only competitions not finished can be added (#614; the database checks it too).
  const addable = competitions.coming.filter(
    (c) => !league.competitionSlugs.includes(c.slug) && isOpenToLeagues(c, now.toISOString()),
  );
  // Seasons, closure and the end of a season (#1201); predictions leagues, not the official one.
  const closed = league.closedAt !== undefined;
  const seasonName_ = seasonName(season);
  const seasonFinished =
    seasonOver(season, today, cutover) &&
    events.length > 0 &&
    events.every((e) => e.phase === "finished" || e.phase === "cancelled");
  const frozen = closed || seasonFinished;
  const lastSeason = seasons.length > 0 ? Math.max(...seasons) : current;
  const inProgress = events.some((e) => e.phase === "locked");
  const canClose = isOwner && !league.isOfficial;
  // One season picker for every ranking (#1963): the league's seasons, the newest first.
  const seasonHref = (s: number) => `/ligues/${id}?onglet=classement&saison=${s}`;
  const seasonOptions = [...seasons]
    .sort((a, b) => b - a)
    .map((s) => ({ season: s, href: seasonHref(s), state: seasonState(s, today, cutover) }));
  // A season without any point never shows a list of zeros: it offers the one with points.
  const otherScored = scoredSeasons(counted, cutover).find((s) => s !== season);
  const withoutPoints =
    otherScored !== undefined && ranking.every((r) => r.points === 0)
      ? { season: otherScored, href: seasonHref(otherScored) }
      : null;
  const frozenRows = ranking.map((r) => ({
    userId: r.userId,
    pseudo: members.find((m) => m.userId === r.userId)?.pseudo ?? "",
    points: r.points,
    rank: r.rank,
  }));
  const closedAction = league.closedAt
    ? closedLeagueAction(league.closedAt.slice(0, 10), today, cutover)
    : null;
  const owner = members.find((m) => m.userId === league.ownerId);
  const alone = league.memberCount <= 1;
  // The members present first, then the ones gone, greyed (#1202).
  const present = members.filter((m) => !m.leftAt);
  const gone = members.filter((m) => m.leftAt);
  const pointsOf = (userId: string) => ranking.find((r) => r.userId === userId)?.points ?? 0;
  const myRow = ranking.find((r) => r.userId === ports.userId);
  const removed = query.retire ? gone.find((m) => m.userId === query.retire) : undefined;

  // Just joined a league under way (#1256): where I stand and the event to predict next.
  const progress = leagueProgress(events);
  const next = progress.next;
  const welcome =
    progress.played > 0 && !gone.some((m) => m.userId === ports.userId)
      ? {
          text: next
            ? messages.leagues.welcomeText(
                myRow?.rank ?? present.length,
                next.name,
                messages.leagues.shortWhen(next.lockAt ?? next.startsAt),
              )
            : messages.leagues.welcomeTextNoEvent(myRow?.rank ?? present.length),
          href: next?.slug ? `/epreuves/${next.slug}?ligue=${id}` : null,
        }
      : null;

  // « Pronos » (#1447): the competition chosen, its finals in three sections.
  const pronosHref = (competition?: string) =>
    `/ligues/${id}?${new URLSearchParams({ onglet: "pronos", ...(competition ? { competition } : {}) })}`;
  const nowSlugs = nowCompetitions(counted, today);
  const chosen = counted.find((c) => c.slug === query.competition);
  const pronos =
    tab === "pronos"
      ? leaguePronos(finals, { now, competitions: chosen ? [chosen.slug] : nowSlugs })
      : null;
  const competitionName = (slug: string) => {
    const c = known.find((k) => k.slug === slug);
    return c ? (c.city ?? c.name) : "";
  };
  const evening = pronos ? nearestEvening(pronos.open, EVENING_MAX) : null;
  const others =
    pronos && !closed
      ? await loadOtherLeagues(
          ports,
          pronos.open.filter((e) => predicted.has(e.id)),
        )
      : {};
  const jokerName = (eventId: string) => {
    const joker = jokers?.onEvent.get(eventId);
    return joker ? messages.leagueJokers.name[joker] : null;
  };
  const athleteNames = (eventId: string) =>
    podiums.get(eventId)?.podium?.map((a) => (a ? a.name : null)) ?? null;
  const prono = (e: (typeof finals)[number]): PronoFinal => ({
    id: e.id,
    slug: e.slug,
    name: e.name,
    family: e.family ?? null,
    competition: competitionName(e.competitionSlug),
    startsAt: e.startsAt,
    lockAt: e.lockAt,
    podium: predicted.has(e.id) ? (athleteNames(e.id) ?? [null, null, null]) : null,
    leagues: predicted.has(e.id)
      ? {
          others: (others[e.id] ?? []).filter((l) => l !== id).length,
          joker: jokerName(e.id),
        }
      : undefined,
    winner: e.winner ?? null,
    cancellation: e.cancellation,
    points: e.phase === "finished" ? (myPoints[e.id] ?? null) : null,
  });
  const choice = (c: (typeof counted)[number]): CompetitionChoice => {
    const theirs = finals.filter((e) => e.competitionSlug === c.slug && e.counts);
    const finished = theirs.filter((e) => e.phase === "finished");
    return {
      key: c.slug,
      name: c.name,
      sub: messages.leagues.pronos.competitionSub(
        messages.competition.dates(c.startsOn, c.endsOn),
        theirs.length,
        toPlayCount(theirs, predicted, now),
        finished.length > 0 ? finished.reduce((n, e) => n + (myPoints[e.id] ?? 0), 0) : null,
      ),
      href: pronosHref(c.slug),
      season: competitionSeason(c, cutover),
    };
  };
  const nowChoice: CompetitionChoice = {
    key: "",
    name: messages.leagues.pronos.now,
    sub: messages.leagues.pronos.nowSub(
      toPlayCount(
        finals.filter((e) => nowSlugs.includes(e.competitionSlug)),
        predicted,
        now,
      ),
    ),
    href: pronosHref(),
  };
  const groups = competitionGroups(counted, today);

  const page = messages.leagues.page;
  const viewTitle = {
    fil: messages.leagues.feed.title,
    membres: messages.leagues.membersTitle(league.memberCount),
    inviter: messages.leagues.inviteSection,
  } as const;
  const tabs = LEAGUE_TABS.map((t) => ({
    id: t,
    label: page.tabs[t],
    href: `/ligues/${id}?onglet=${t}`,
    ...(t === "pronos" ? { badge: { count: toPlay, srLabel: page.tabBadge(toPlay) } } : {}),
  }));
  const status = (message: string) => (
    <p role="status" className={STATUS}>
      {message}
    </p>
  );

  // « Plus sur la ligue » (#1447): the feed, the members and the invitation, under the ranking.
  const more = (
    <nav aria-label={page.moreLabel} className="grid grid-cols-3 gap-2">
      {(
        [
          ["fil", page.more.feed],
          ["membres", page.more.members(league.memberCount)],
          ["inviter", page.more.invite],
        ] as const
      ).map(([v, label]) => (
        <Link
          key={v}
          href={`/ligues/${id}?onglet=${v}`}
          aria-current={v === view ? "page" : undefined}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-game-card px-2 ring-1 ring-game-edge text-center text-sm font-bold text-game-ink focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none aria-[current=page]:bg-game-tab aria-[current=page]:text-game-tab-ink"
        >
          {label}
        </Link>
      ))}
    </nav>
  );

  // « Inviter » (#1624): the code on a bib, share and copy; the creator can change the code.
  const invite = (
    <section
      aria-labelledby="league-invite"
      className="flex flex-col gap-3 rounded-3xl bg-game-card p-4 ring-1 ring-game-edge"
    >
      <h2 id="league-invite" className={cn(PAGE_TITLE, "text-xl")}>
        {messages.leagues.inviteSection}
      </h2>
      {query.code === "nouveau" && status(messages.leagues.codeChanged)}
      <ShareInvite
        game
        code={league.inviteCode}
        leagueName={league.name}
        isPublic={league.isPublic}
      />
      {isOwner && !league.isOfficial && <ChangeLeagueCodeForm leagueId={id} />}
    </section>
  );

  return (
    <main id="main" className="relative z-0 flex flex-1 flex-col bg-game-page text-game-ink">
      {view === null && (
        <LeagueHeader
          name={league.name}
          isPublic={league.isPublic}
          players={league.memberCount}
          createdBy={
            isOwner
              ? messages.leagues.createdByMe
              : owner
                ? messages.leagues.createdBy(owner.pseudo)
                : null
          }
          rank={myRow && myRow.points > 0 ? myRow.rank : null}
          points={myRow?.points ?? 0}
          toPlay={toPlay}
          toPlayHref={pronosHref()}
          back={{ href: "/ligues", label: messages.leagues.back }}
        />
      )}
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-4">
        <SuspensionBanner />
        {jokerChoice.offered.length > 0 && (
          <JokerOffer
            href={`/ligues/${id}/jokers`}
            names={jokerChoice.offered.map((j) => messages.leagueJokers.name[j])}
          />
        )}
        {view === null && (
          <ViewTabs
            label={page.tabsLabel(league.name)}
            tabs={tabs}
            selected={tab}
            idPrefix="league-tab"
            panelId="league-panel"
            tone="game"
          />
        )}

        <div
          id="league-panel"
          {...(view === null ? tabPanelProps(tabs.length, "league-tab", tab) : {})}
          className="flex flex-col gap-4"
        >
          {view !== null && (
            <div className="flex flex-col gap-2">
              <Link
                href={`/ligues/${id}?onglet=classement`}
                className="inline-flex min-h-11 items-center self-start break-words font-semibold text-game-ink-soft focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
              >
                ‹ {league.name}
              </Link>
              <h1 className={PAGE_TITLE}>{viewTitle[view]}</h1>
            </div>
          )}

          {tab === "classement" && view === null && (
            <>
              {query.cloturee === "1" && closed && status(messages.leagues.seasons.closedDone)}
              {closed && (
                <ClosedBanner mine={myRow ? { rank: myRow.rank, points: myRow.points } : null} />
              )}
              <SeasonPicker
                seasons={seasonOptions}
                shown={season}
                note={messages.seasonChoice.leagueNote}
              />
              {withoutPoints && members.length > 1 && (
                <SeasonWithoutPoints
                  shown={season}
                  withPoints={withoutPoints}
                  body={messages.seasonChoice.noPointsLeague(seasonName(withoutPoints.season))}
                />
              )}
              {frozen && members.length > 1 && (
                <FinalPodium season={seasonName_} rows={frozenRows} />
              )}
              {seasonFinished && !closed && season === lastSeason && (
                <NewSeasonCard
                  nextSeason={seasonName(season + 1)}
                  finishedSeason={seasonName_}
                  isOwner={isOwner}
                  myRank={myRow?.rank ?? null}
                >
                  {isOwner && <AddLeagueCompetitionForm leagueId={id} choices={addable} />}
                </NewSeasonCard>
              )}
              {query.bienvenue === "1" && welcome && (
                <section
                  role="status"
                  className="flex flex-col gap-3 rounded-card border border-border bg-success/15 p-4 text-sm"
                >
                  <p>
                    <strong className="block break-words text-foreground">
                      {messages.leagues.welcomeTitle}
                    </strong>
                    {welcome.text}
                  </p>
                  {welcome.href && (
                    <Link href={welcome.href} className={buttonVariants()}>
                      {messages.leagues.welcomePredict}
                    </Link>
                  )}
                </section>
              )}
              {query.ajoutee === "1" && status(messages.leagues.added)}
              {families.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <FamilyBadge families={families.map((f) => f.family)} className="text-sm" />
                  {canAddFamily && (
                    <Link
                      href={`/ligues/${id}/familles`}
                      className="inline-flex min-h-11 items-center px-1 text-sm font-bold"
                    >
                      {messages.leagues.addFamily}
                    </Link>
                  )}
                </div>
              )}
              {families
                .filter((f) => f.addedAt !== null)
                .map((f) => (
                  <p
                    key={f.family}
                    role="status"
                    className="rounded-2xl bg-brand-soft px-3.5 py-3 text-sm font-semibold text-brand-ink"
                  >
                    {messages.leagues.familyAdded(messages.leagues.family[f.family], f.addedAt!)}
                  </p>
                ))}
              {alone && (
                <InviteBanner
                  code={league.inviteCode}
                  leagueName={league.name}
                  isPublic={league.isPublic}
                />
              )}
              {members.length > 1 && !withoutPoints && (
                <>
                  <LeagueRanking rows={ranking} meId={ports.userId} />
                  <details className="group self-end text-right">
                    <summary className="ml-auto grid size-11 cursor-pointer list-none place-items-center rounded-full border border-border font-extrabold [&::-webkit-details-marker]:hidden">
                      <span aria-hidden>?</span>
                      <span className="sr-only">{messages.leagues.tieHelp}</span>
                    </summary>
                    <p className="mt-2 rounded-card bg-muted p-4 text-left text-sm text-muted-foreground">
                      {messages.leagues.tieRule}
                    </p>
                  </details>
                </>
              )}
              {latest && <LatestResult {...latest} />}
              {families.length > 0 && (
                <LeagueEventList
                  events={events}
                  title={messages.leagues.eventsTitle}
                  leagueId={id}
                  pronosHref={pronosHref()}
                  predictedIds={[...predicted]}
                  toPlay={toPlay}
                  closed={league.closedAt !== undefined}
                />
              )}
              {more}
              <LeagueCompetitions
                competitions={seasonCompetitions}
                addableCount={addable.length}
                isOwner={isOwner}
              >
                <AddLeagueCompetitionForm leagueId={id} choices={addable} />
              </LeagueCompetitions>
              {canClose && closedAction && (
                <LeagueClosureForm
                  leagueId={id}
                  leagueName={league.name}
                  kind={closedAction}
                  nextSeason={seasonName(seasonOf(today, cutover))}
                />
              )}
              {canClose && !closed && (
                <LeagueClosureForm
                  leagueId={id}
                  leagueName={league.name}
                  kind="close"
                  disabledNote={inProgress ? messages.leagues.seasons.closeBlocked : undefined}
                />
              )}
            </>
          )}

          {tab === "pronos" && pronos && evening && (
            <LeaguePronos
              leagueId={id}
              now={now}
              picker={
                <CompetitionPicker
                  current={chosen ? choice(chosen) : nowChoice}
                  now={nowChoice}
                  preferredSeason={displayedSeason(counted, today, cutover)}
                  groups={{
                    current: groups.current.map(choice),
                    coming: groups.coming.map(choice),
                    finished: groups.finished.map(choice),
                  }}
                />
              }
              first={closed ? [] : evening.first.map(prono)}
              rest={
                closed
                  ? []
                  : evening.rest.map((g) => ({
                      competition: competitionName(g.competitionSlug),
                      events: g.events.map(prono),
                    }))
              }
              live={pronos.live.map(prono)}
              finished={pronos.finished.map(prono)}
            />
          )}

          {tab === "jokers" &&
            (jokers ? (
              <>
                <LeagueJokerGrid jokers={jokers.all} values={jokerValuesOf(await loadScale())} />
                {jokersEditable && (
                  <Link href={`/ligues/${id}/jokers`} className={GAME_OUTLINE_BUTTON}>
                    {messages.leagueJokers.edit.link}
                  </Link>
                )}
                <PlayedJokers used={jokers.used} />
              </>
            ) : (
              <p className="rounded-2xl bg-game-card p-4 text-sm text-game-ink-soft">
                {messages.leagues.jokersTab.none}
              </p>
            ))}

          {view === "fil" &&
            (feed === "error" ? (
              <ErrorNotice
                retryHref={`/ligues/${id}?onglet=fil`}
                message={messages.errors.LEAGUES_UNAVAILABLE}
              />
            ) : (
              <LeagueFeed
                game
                groups={feed?.[0] ?? []}
                reactions={
                  feed
                    ? {
                        leagueId: id,
                        byMoment: feed[1],
                        actions: {
                          react: reactToMomentAction,
                          send: sendMomentMessageAction,
                          report: reportMomentReactionAction,
                        },
                      }
                    : undefined
                }
              />
            ))}
          {view === "membres" && (
            <>
              {removed && status(messages.leagues.removedDone(removed.pseudo))}
              {invite}
              <section aria-labelledby="league-players" className="flex flex-col gap-2">
                <h2 id="league-players" className={cn(PAGE_TITLE, "text-xl")}>
                  {messages.leagues.playersTitle}
                </h2>
                {isOwner && !runs && (
                  <p className="text-sm text-game-ink-soft">{messages.leagues.officialStays}</p>
                )}
                <ul
                  aria-label={messages.leagues.tabs.members}
                  className="flex flex-col overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge"
                >
                  {[...present, ...gone].map((m) => {
                    const departure = departureOf(m);
                    return (
                      <li
                        key={m.userId}
                        className={cn(
                          "flex min-h-14 flex-wrap items-center gap-3 border-b border-game-edge px-3 py-2 last:border-b-0",
                          departure && "text-game-ink-muted",
                        )}
                      >
                        <Bib
                          number={String(m.bib.number)}
                          band={m.bib.color}
                          size="sm"
                          className={departure ? "opacity-60" : undefined}
                        />
                        <span className="min-w-0 flex-1 font-bold break-words">
                          {m.pseudo}
                          {departure && (
                            <span className="block text-xs font-semibold">
                              {messages.leagues.memberGone[departure]}
                            </span>
                          )}
                        </span>
                        {m.userId === league.ownerId && (
                          <span className="rounded-full bg-game-gold px-2.5 py-0.5 text-xs font-extrabold text-game-night">
                            {messages.leagues.owner}
                          </span>
                        )}
                        {runs && !departure && m.userId !== ports.userId && (
                          <RemoveMemberForm
                            leagueId={id}
                            userId={m.userId}
                            pseudo={m.pseudo}
                            points={pointsOf(m.userId)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
              {(runs || !isOwner) && (
                <>
                  <h2 className={cn(PAGE_TITLE, "pt-2 text-xl")}>{messages.leagues.actions}</h2>
                  {runs && league.memberCount > 1 ? (
                    <div className="flex flex-col gap-3">
                      <p className="text-sm text-game-ink-soft">{messages.leagues.ownerStays}</p>
                      <Link
                        href={`/ligues/${id}/confier`}
                        className="inline-flex min-h-12 w-full items-center justify-between rounded-2xl bg-game-card px-4 font-bold text-game-ink ring-1 ring-game-edge focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
                      >
                        {messages.leagues.handOver}
                        <span aria-hidden>›</span>
                      </Link>
                    </div>
                  ) : (
                    <LeaveLeagueForm
                      leagueId={id}
                      confirm={
                        runs
                          ? undefined
                          : {
                              leagueName: league.name,
                              rank: myRow?.rank ?? null,
                              points: myRow?.points ?? 0,
                            }
                      }
                    />
                  )}
                </>
              )}
              {league.isPublic && !isOwner && <ReportLeagueForm leagueId={id} name={league.name} />}
            </>
          )}

          {view === "inviter" && (
            <>
              {query.nouvelle === "1" && status(messages.leagues.created)}
              {invite}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default withSuspension(withPseudoReports(LeaguePage));
