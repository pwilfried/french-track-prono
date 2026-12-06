import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getLeagueEventResult, type LeagueCounting } from "@/application/league-event-result";
import { getMyLeagueJokers } from "@/application/league-jokers";
import { getLeagueFeed } from "@/application/league-moments";
import { getLeague } from "@/application/leagues";
import { getMomentReactions } from "@/application/moment-reactions";
import { departureOf, getLeagueRanking } from "@/application/rankings";
import { ErrorNotice } from "@/components/error-notice";
import { Leaderboard } from "@/components/leaderboard/leaderboard";
import {
  AddLeagueCompetitionForm,
  ChangeLeagueCodeForm,
  LeaveLeagueForm,
  RemoveMemberForm,
  ReportLeagueForm,
} from "@/components/leagues/league-forms";
import { FamilyBadge } from "@/components/leagues/family-badge";
import { LeagueCompetitions } from "@/components/leagues/league-competitions";
import { LatestResult } from "@/components/leagues/latest-result";
import { LeagueEventList, type LeagueEventItem } from "@/components/leagues/league-event-list";
import { LeagueFeed } from "@/components/leagues/league-feed";
import { InviteBanner } from "@/components/leagues/invite-banner";
import { LeagueClosureForm } from "@/components/leagues/league-closure";
import {
  ClosedBanner,
  FinalPodium,
  NewSeasonCard,
  SeasonPicker,
} from "@/components/leagues/league-season";
import { LeagueHero } from "@/components/leagues/league-hero";
import { MyJokers, type PlayedJoker } from "@/components/leagues/league-jokers";
import { LeaguePredict } from "@/components/leagues/league-predict";
import { LeagueTabs } from "@/components/leagues/league-tabs";
import { ShareInvite } from "@/components/leagues/share-invite";
import { Bib } from "@/components/profile/bib";
import { buttonVariants } from "@/components/ui/button";
import { isOpenToLeagues } from "@/domain/league";
import { closedLeagueAction, currentLeagueSeason, leagueSeasons } from "@/domain/league-season";
import { competitionSeason, seasonName, seasonOf, seasonOver } from "@/domain/season";
import { addableFamilies } from "@/domain/league-families";
import { leagueProgress } from "@/domain/league-list";
import { createSupabaseRevealRepository } from "@/infra";

import { currentCompetitionDay, loadCompetitions, loadSeasonCutover } from "../../competition";
import { messages } from "../../messages.fr";
import { publicEventReader } from "../../public-data";
import { getSessionClient } from "../../session";
import { leaguePorts, loadLeagueEvents, loadLeaguePredict } from "../data";
import {
  reactToMomentAction,
  reportMomentReactionAction,
  sendMomentMessageAction,
} from "./reaction-actions";

const TABS = ["classement", "fil", "membres", "inviter"] as const;
type Tab = (typeof TABS)[number];
/** The tabs in the bar; « inviter » opens from the « Inviter » button of the header (#552). */
const BAR: { tab: Tab; label: string }[] = [
  { tab: "classement", label: messages.leagues.tabs.ranking },
  { tab: "fil", label: messages.leagues.tabs.feed },
  { tab: "membres", label: messages.leagues.tabs.members },
];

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
    const season = seasons.find((s) => String(s) === asked) ?? current;
    const seasonSlugs =
      counted.length > 0
        ? counted.filter((c) => competitionSeason(c, cutover) === season).map((c) => c.slug)
        : found.league.competitionSlugs;
    const ranking = await getLeagueRanking(ports).execute({
      leagueId: id,
      competitionSlugs: seasonSlugs,
      families: found.league.families,
      competitionAddedAt: found.league.competitionAddedAt,
      today: currentCompetitionDay(),
    });
    // A league limited to families lists its events, the others greyed « Hors ligue » (#613);
    // every league lists its finals closed or finished, each opening its result (#1155).
    const families = found.league.families ?? [];
    const events = await loadLeagueEvents({ competitionSlugs: seasonSlugs, families });
    return { ...found, ranking, events, seasons, current, season, cutover, today };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "LEAGUE_NOT_FOUND") notFound();
      return "error" as const;
    }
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
    return { remaining: hand.remaining, used };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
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

export default async function LeaguePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    onglet?: string;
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
  const tab = TABS.find((t) => t === query.onglet) ?? "classement";
  const ports = await leaguePorts(`/ligues/${id}`);
  const [loaded, competitions, feed] = await Promise.all([
    load(id, ports, query.saison),
    loadCompetitions(),
    // The feed and its reactions are read only on its tab (#671, #672).
    tab === "fil"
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

  const { league, members, ranking, events, seasons, current, season, cutover, today } = loaded;
  const [jokers, latest] =
    tab === "classement"
      ? await Promise.all([
          loadMyJokers(id, league.competitionSlugs, ports),
          loadLatestResult(id, league, events, ports),
        ])
      : [null, null];
  const isOwner = league.ownerId === ports.userId;
  const families = league.families ?? [];
  const canAddFamily = isOwner && addableFamilies(families).length > 0;
  const known = [...competitions.coming, ...competitions.past];
  const counted = known.filter((c) => league.competitionSlugs.includes(c.slug));
  // Only competitions not finished can be added (#614; the database checks it too).
  const now = new Date().toISOString();
  const addable = competitions.coming.filter(
    (c) => !league.competitionSlugs.includes(c.slug) && isOpenToLeagues(c, now),
  );
  const owner = members.find((m) => m.userId === league.ownerId);
  // Seasons, closure and the end of a season (#1201); predictions leagues, not the official one.
  const closed = league.closedAt !== undefined;
  const seasonName_ = seasonName(season);
  const seasonFinished =
    seasonOver(season, today, cutover) &&
    events.length > 0 &&
    events.every((e) => e.phase === "finished");
  const frozen = closed || seasonFinished;
  const lastSeason = seasons.length > 0 ? Math.max(...seasons) : current;
  const inProgress = events.some((e) => e.phase === "locked");
  const canClose = isOwner && !league.isOfficial;
  const seasonChips = [...seasons]
    .sort((a, b) => (a === current ? -1 : b === current ? 1 : b - a))
    .map((s) => ({
      name: seasonName(s),
      href: `/ligues/${id}?saison=${s}`,
      active: s === season,
      state:
        s === current
          ? ("current" as const)
          : seasonOver(s, today, cutover)
            ? ("finished" as const)
            : ("past" as const),
    }));
  const frozenRows = ranking.map((r) => ({
    userId: r.userId,
    pseudo: members.find((m) => m.userId === r.userId)?.pseudo ?? "",
    points: r.points,
    rank: r.rank,
  }));
  const closedAction = league.closedAt
    ? closedLeagueAction(league.closedAt.slice(0, 10), today, cutover)
    : null;
  const subtitle = [
    messages.leagues.players(league.memberCount),
    isOwner
      ? messages.leagues.createdByMe
      : owner
        ? messages.leagues.createdBy(owner.pseudo)
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const alone = league.memberCount <= 1;
  // The members present first, then the ones gone, greyed (#1202).
  const present = members.filter((m) => !m.leftAt);
  const gone = members.filter((m) => m.leftAt);
  const pointsOf = (userId: string) => ranking.find((r) => r.userId === userId)?.points ?? 0;
  const myRow = ranking.find((r) => r.userId === ports.userId);
  const removed = query.retire ? gone.find((m) => m.userId === query.retire) : undefined;
  // Not on « Inviter »: it is about the friends, not my predictions (#1069).
  const predict =
    tab === "inviter"
      ? null
      : await loadLeaguePredict({
          userId: ports.userId,
          competitionSlugs: league.competitionSlugs,
          families,
          competitions: competitions.coming,
        });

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

  return (
    <main id="main" className="flex flex-1 flex-col">
      <LeagueHero
        title={league.name}
        subtitle={subtitle}
        back={{ href: "/ligues", label: messages.leagues.back }}
        icon="🏆"
        action={
          <Link
            href={`/ligues/${id}?onglet=inviter`}
            aria-current={tab === "inviter" ? "page" : undefined}
            className={`${buttonVariants({ variant: "outline" })} px-4 text-sm`}
          >
            {messages.leagues.invite}
          </Link>
        }
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-5">
        {tab !== "inviter" && !closed && (
          <LeaguePredict call={predict} now={new Date()} leagueId={id} />
        )}
        <LeagueTabs
          label={league.name}
          tabs={BAR.map(({ tab: t, label }) => ({
            href: `/ligues/${id}?onglet=${t}`,
            label: t === "membres" ? `${label} (${league.memberCount})` : label,
            active: t === tab,
          }))}
        />

        {tab === "classement" && (
          <>
            {query.cloturee === "1" && closed && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {messages.leagues.seasons.closedDone}
              </p>
            )}
            {closed && (
              <ClosedBanner mine={myRow ? { rank: myRow.rank, points: myRow.points } : null} />
            )}
            <SeasonPicker seasons={seasonChips} />
            {frozen && members.length > 1 && <FinalPodium season={seasonName_} rows={frozenRows} />}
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
            {query.ajoutee === "1" && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {messages.leagues.added}
              </p>
            )}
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
            {latest && <LatestResult {...latest} />}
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
            <LeagueCompetitions
              competitions={counted.filter((c) => competitionSeason(c, cutover) === season)}
              addableCount={addable.length}
              isOwner={isOwner}
            >
              <AddLeagueCompetitionForm leagueId={id} choices={addable} />
            </LeagueCompetitions>
            {families.length > 0 && (
              <LeagueEventList events={events} title={messages.leagues.eventsTitle} leagueId={id} />
            )}
            {members.length > 1 && (
              <>
                <Leaderboard rows={ranking} meId={ports.userId} retryHref={`/ligues/${id}`} />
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
            {/* Whole competitions: only the finals closed or finished; the others are to predict. */}
            {families.length === 0 && events.some((e) => e.phase !== "upcoming") && (
              <LeagueEventList
                events={events.filter((e) => e.phase !== "upcoming")}
                title={messages.leagues.finalsTitle}
                leagueId={id}
              />
            )}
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
            {jokers && <MyJokers remaining={jokers.remaining} used={jokers.used} />}
          </>
        )}

        {tab === "fil" &&
          (feed === "error" ? (
            <ErrorNotice
              retryHref={`/ligues/${id}?onglet=fil`}
              message={messages.errors.LEAGUES_UNAVAILABLE}
            />
          ) : (
            <LeagueFeed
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

        {tab === "membres" && (
          <>
            {removed && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {messages.leagues.removedDone(removed.pseudo)}
              </p>
            )}
            <ul aria-label={messages.leagues.tabs.members} className="flex flex-col">
              {[...present, ...gone].map((m) => {
                const departure = departureOf(m);
                return (
                  <li
                    key={m.userId}
                    className={`flex min-h-13 flex-wrap items-center gap-3 border-b py-2 ${
                      departure
                        ? "border-dashed border-border text-muted-foreground"
                        : "border-border"
                    }`}
                  >
                    <Bib bib={m.bib} />
                    <span className="min-w-0 flex-1 break-words font-bold">
                      {m.pseudo}
                      {departure && (
                        <span className="block text-xs font-semibold">
                          {messages.leagues.memberGone[departure]}
                        </span>
                      )}
                    </span>
                    {m.userId === league.ownerId && (
                      <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-extrabold text-secondary-foreground">
                        {messages.leagues.owner}
                      </span>
                    )}
                    {isOwner && !departure && m.userId !== ports.userId && (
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
            <h2 className="pt-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {messages.leagues.actions}
            </h2>
            {isOwner && league.memberCount > 1 ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-border p-3.5">
                <p className="text-sm">{messages.leagues.ownerStays}</p>
                <Link
                  href={`/ligues/${id}/confier`}
                  className={`${buttonVariants({ variant: "outline" })} w-full`}
                >
                  {messages.leagues.handOver}
                </Link>
              </div>
            ) : (
              <LeaveLeagueForm
                leagueId={id}
                confirm={
                  isOwner
                    ? undefined
                    : {
                        leagueName: league.name,
                        rank: myRow?.rank ?? null,
                        points: myRow?.points ?? 0,
                      }
                }
              />
            )}
            {league.isPublic && !isOwner && <ReportLeagueForm leagueId={id} name={league.name} />}
          </>
        )}

        {tab === "inviter" && (
          <>
            {query.nouvelle === "1" && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {messages.leagues.created}
              </p>
            )}
            {query.code === "nouveau" && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {messages.leagues.codeChanged}
              </p>
            )}
            <ShareInvite
              code={league.inviteCode}
              leagueName={league.name}
              isPublic={league.isPublic}
            />
            {isOwner && !league.isOfficial && <ChangeLeagueCodeForm leagueId={id} />}
          </>
        )}
      </div>
    </main>
  );
}
