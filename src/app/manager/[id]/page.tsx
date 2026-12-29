import Link from "next/link";
import { notFound } from "next/navigation";
import { SECTION_TITLE } from "@/components/game/section-title";

import { UseCaseError } from "@/application/errors";
import { getManagerFeed } from "@/application/manager-feed";
import { getManagerSeason, type MySeason } from "@/application/manager-home";
import { getSeasonHead, type SeasonHead } from "@/application/manager-season-head";
import {
  getManagerLeague,
  listManagerNewJokers,
  listSeasonCompetitions,
  mercatoLaunch,
  plannedCompetitions,
  plannedFormat,
  seasonFits,
  type ManagerLeagueFile,
  type SeasonCompetition,
} from "@/application/manager-leagues";
import { getManagerRules } from "@/application/manager-rules";
import {
  getReplacementPlace,
  listReplaceable,
  listTakeovers,
  type ReplacementPlace,
  type Takeover,
} from "@/application/manager-replacement";
import { ErrorNotice } from "@/components/error-notice";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { JokerOffer } from "@/components/leagues/joker-choice";
import { LeagueFeed } from "@/components/leagues/league-feed";
import { LeagueHead } from "@/components/manager/league-head";
import { LeagueTabs } from "@/components/leagues/league-tabs";
import { ShareInvite } from "@/components/leagues/share-invite";
import { LeagueRulesSheet } from "@/components/manager/league-rules-sheet";
import { SeasonFormatCard } from "@/components/manager/season-format-card";
import { MySeasonCard } from "@/components/manager/manager-home";
import { HEAD_STAGES, SeasonHeadBlocks } from "@/components/manager/season-head";
import { managerPhase } from "@/components/manager/manager-league-card";
import { PlayerHead } from "@/components/game/player-head";
import { Bars, Book, Calendar, Cup, Flag, IdCard, Runner, Target } from "@/components/game/icons";
import type { ReactElement } from "react";
import { competitionDay, utcToParis } from "@/domain/competition";
import type { FeedGroup } from "@/domain/league-moments";
import { seasonName, seasonOf } from "@/domain/season";
import {
  automaticRounds,
  mercatoCalendar,
  mercatoDeadline,
  mercatoStatus,
  playersAwaited,
  splitByStart,
} from "@/domain/manager-league";
import type { RoundRules } from "@/domain/manager-round";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import {
  createSupabaseEventReader,
  createSupabaseManagerBids,
  createSupabaseManagerCatalogue,
  createSupabaseManagerDuelRepository,
  createSupabaseManagerFeedRepository,
  createSupabaseManagerLineups,
  createSupabaseManagerRuleRepository,
  createSupabaseManagerSeasonRepository,
} from "@/infra";

import { loadSeasonCutover } from "../../competition";
import { messages } from "../../messages.fr";
import { getSessionClient } from "../../session";
import { managerPorts, replacementPorts } from "../data";
import { DeleteManagerLeagueForm } from "../delete-form";
import { LeaveManagerLeagueForm } from "../leave-form";
import { ReplacementBlock } from "../replacement-block";
import { CompetitionsForm, LaunchMercatoForm, MercatoSettingsForm } from "../mercato-form";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../suspension";

const text = messages.manager;

/** « Saison », the league itself, then « Fil », its moments (#875). */
const TABS = ["saison", "fil"] as const;
/** The feed shows its 10 latest cards, then « Voir plus » (#979). */
const FEED_PAGE = 10;

/** The league's competitions still to come, then those available it does not have, first one first. */
function competitionChoices(league: SeasonCompetition[], available: SeasonCompetition[]) {
  const ids = new Set(league.map((c) => c.id));
  return [...league, ...available.filter((c) => !ids.has(c.id))].sort((a, b) =>
    a.firstEventAt.localeCompare(b.firstEventAt),
  );
}

/**
 * A Manager league (#419), entered from the Manager tab (#774): its phase and participants, « Ma
 * saison » with the action of the moment (#606), its competitions and its mercato (set and
 * launched by its creator, #619, #644), what is inside, its frozen rules.
 */
async function ManagerLeaguePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ onglet?: string; introuvable?: string; reprise?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const tab = TABS.find((t) => t === query.onglet) ?? "saison";
  const ports = await managerPorts(`/manager/${id}`);
  const now = new Date();
  let league: ManagerLeagueFile | "error";
  let season: MySeason | "error" = "error";
  let feed: FeedGroup[] | "error" | null = null;
  let head: SeasonHead | "error" | null = null;
  try {
    [league, season, feed, head] = await Promise.all([
      getManagerLeague(ports).execute({ id }),
      leagueSeason(ports, id, now),
      // The feed is read only on its tab, the head of the season on the other.
      tab === "fil" ? leagueFeed(id) : null,
      tab === "saison" ? seasonHead(ports, id, now) : null,
    ]);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    league = "error";
  }
  if (league === "error") {
    return (
      <main id="main" className="mx-auto w-full max-w-md px-4 py-6">
        <ErrorNotice retryHref={`/manager/${id}`} message={messages.errors.LEAGUES_UNAVAILABLE} />
      </main>
    );
  }

  const count = league.participants.length;
  const { mercato, rules } = league;
  const awaited = playersAwaited(mercatoLaunch(league));
  const isOwner = league.ownerId === ports.userId;
  const open = mercato.openedAt !== null;
  // Before a start time is set, the calendar shows the length of the first round only.
  const known = mercato.openedAt ?? mercato.startsAt;
  const calendarStart = known ?? now.toISOString();
  // The mercato ends at the latest when the season starts (#1166).
  const deadline = mercatoDeadline(league.competitions, calendarStart, rules.rounds);
  // A round closed early, everyone done, moves the next ones (#1084).
  const status = mercatoStatus({
    openedAt: mercato.openedAt,
    closedAt: mercato.closedAt,
    rounds: rules.rounds,
    now: now.toISOString(),
    closed: mercato.closedRounds,
    deadline,
  });
  const calendar = mercatoCalendar({
    start: calendarStart,
    rounds: rules.rounds,
    now: now.toISOString(),
    open,
    over: status.phase === "over",
    closed: mercato.closedRounds,
    deadline,
  });
  // The format the league plays, or would play if the mercato opened as planned (#2100).
  const format = plannedFormat(league, now.toISOString());
  const counted = plannedCompetitions(league, now.toISOString());
  // The season of the game (#1225): the one of its last competition, else today's.
  const lastStart = league.competitions.reduce(
    (max, c) => (c.firstEventAt > max ? c.firstEventAt : max),
    "",
  );
  const gameSeason = seasonName(
    seasonOf(competitionDay(lastStart || now.toISOString()), await loadSeasonCutover()),
  );
  // Those already started do not count any more, ticked or not (#2818).
  const { started, coming } = splitByStart(league.competitions, now.toISOString());
  // The creator may add competitions still available until the mercato opens.
  const available =
    isOwner && !open
      ? await listSeasonCompetitions(ports)
          .execute()
          .catch(() => [])
      : [];
  const frenchTrack = isOwner && !open ? await frenchTrackRounds() : "error";
  const short = !open && !seasonFits(league, new Date().toISOString());
  // The creator of a private league changes its jokers until the mercato opens (#2212); a joker
  // the admin turned on since is offered, never added by itself.
  const jokersEditable = isOwner && !open && !league.isPublic;
  const newJokers = jokersEditable
    ? await listManagerNewJokers(ports)
        .execute({ leagueId: league.id })
        .catch(() => [])
    : [];
  // Once the mercato is closed, what only served it leaves the page (#1169).
  const closed = mercato.closedAt !== null;
  // Once the mercato is open, nobody leaves: a player gets replaced (#1984).
  const [myPlace, takeovers, replaceable] =
    tab === "saison" && open
      ? await replacementState(league.id, ports.userId)
      : [null, [] as Takeover[], new Set<string>()];
  const takenFrom = new Map(takeovers.map((t) => [t.userId, t]));
  const stagedHead =
    head && head !== "error" && (HEAD_STAGES as readonly string[]).includes(head.stage)
      ? head
      : null;

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <LeagueHead
        name={league.name}
        place={
          season !== "error" && season.standing
            ? {
                rank: season.standing.rank,
                total: count + mercato.emptyTeams,
                points: season.standing.points,
              }
            : null
        }
        subtitle={[
          ...(season === "error" ? [] : [managerPhase(season)]),
          text.participantsCount(count, mercato.target),
          league.isPublic ? text.publicBadge : text.privateBadge,
        ].join(", ")}
        back={{ href: "/manager", label: text.back }}
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <SuspensionBanner />
        {query.reprise !== undefined && (
          <p
            role="status"
            className="rounded-2xl bg-game-card px-3.5 py-3 font-semibold text-game-ink ring-2 ring-game-gold-stroke"
          >
            {text.replace.taken}
          </p>
        )}
        {query.introuvable && (
          <p
            role="status"
            className="rounded-2xl bg-game-card px-3.5 py-3 text-sm font-semibold text-game-ink ring-1 ring-game-line"
          >
            {text.pageGone}
          </p>
        )}
        <LeagueTabs
          label={league.name}
          tabs={[
            { href: `/manager/${id}`, label: text.feed.season, active: tab === "saison" },
            {
              href: `/manager/${id}?onglet=fil`,
              label: messages.leagues.tabs.feed,
              active: tab === "fil",
            },
          ]}
        />
        {tab === "fil" ? (
          feed === "error" ? (
            <ErrorNotice
              retryHref={`/manager/${id}?onglet=fil`}
              message={messages.errors.LEAGUES_UNAVAILABLE}
            />
          ) : (
            <LeagueFeed
              groups={feed ?? []}
              pageSize={FEED_PAGE}
              empty={{
                text: text.feed.empty,
                href: `/manager/${id}/catalogue`,
                action: text.feed.toMercato,
              }}
            />
          )
        ) : (
          <>
            {stagedHead ? (
              <SeasonHeadBlocks leagueId={league.id} head={stagedHead} />
            ) : season === "error" || head === "error" ? (
              <ErrorNotice
                retryHref={`/manager/${id}`}
                message={messages.errors.MANAGER_SEASON_UNAVAILABLE}
              />
            ) : (
              <MySeasonCard season={season} now={now} />
            )}
            {!closed && (
              <div
                role="status"
                className={`flex flex-col gap-1 rounded-2xl px-3.5 py-3 text-sm font-semibold ${open || awaited === 0 ? "bg-success/15 text-success-text" : "bg-game-card text-game-ink ring-1 ring-game-line"}`}
              >
                {status.phase === "round" ? (
                  <p>{text.mercatoRound(status.round, text.when(status.endsAt))}</p>
                ) : status.phase === "over" ? (
                  <p>{text.mercatoOver}</p>
                ) : (
                  <>
                    <p>{awaited === 0 ? text.ready : text.awaited(awaited)}</p>
                    {mercato.startsAt && (
                      <p className="font-normal">{text.opensAt(text.when(mercato.startsAt))}</p>
                    )}
                  </>
                )}
                {mercato.emptyTeams > 0 && (
                  <p className="font-normal">{text.emptyTeams(mercato.emptyTeams)}</p>
                )}
              </div>
            )}

            {!open && (
              <SeasonFormatCard players={mercato.target} competitions={counted} format={format} />
            )}

            {isOwner && !open && (
              <section aria-labelledby="mercato" className="flex flex-col gap-3">
                <h2 id="mercato" className={SECTION_TITLE}>
                  {text.mercatoTitle}
                </h2>
                <p className="text-sm text-game-ink-soft">{text.mercatoHint}</p>
                <CompetitionsForm
                  leagueId={league.id}
                  competitions={competitionChoices(coming, available)}
                  started={started}
                  chosen={coming.map((c) => c.id)}
                  players={mercato.target}
                  members={count}
                />
                {frenchTrack === "error" ? (
                  <ErrorNotice
                    retryHref={`/manager/${id}`}
                    message={messages.errors.MANAGER_RULES_UNAVAILABLE}
                  />
                ) : (
                  <MercatoSettingsForm
                    leagueId={league.id}
                    competitions={league.competitions}
                    startsAt={mercato.startsAt ? utcToParis(mercato.startsAt) : ""}
                    rounds={
                      mercato.roundMode === "custom"
                        ? {
                            mode: "custom",
                            firstHours: rules.rounds.firstHours,
                            nextHours: rules.rounds.nextHours,
                          }
                        : { mode: "auto" }
                    }
                    automatic={automaticRounds(mercato.roundMode, rules.rounds, frenchTrack)}
                  />
                )}
                <LaunchMercatoForm leagueId={league.id} awaited={awaited} short={short} />
              </section>
            )}

            {jokersEditable &&
              (newJokers.length > 0 ? (
                <JokerOffer
                  href={`/manager/${league.id}/jokers`}
                  names={newJokers.map((j) => messages.managerJokers.name[j])}
                />
              ) : (
                <Link href={`/manager/${league.id}/jokers`} className={GAME_OUTLINE_BUTTON}>
                  {messages.managerJokers.edit.link}
                </Link>
              ))}

            {!closed && (
              <section aria-labelledby="calendar" className="flex flex-col gap-2">
                <h2 id="calendar" className={SECTION_TITLE}>
                  {text.calendarTitle}
                </h2>
                <ol
                  aria-labelledby="calendar"
                  className="flex flex-col gap-1 rounded-card bg-game-card p-4 text-sm ring-1 ring-game-line"
                >
                  {calendar.map((r) => (
                    <li
                      key={r.round}
                      aria-current={r.state === "current" ? "step" : undefined}
                      className={`flex flex-wrap items-baseline gap-x-1.5 ${r.state === "past" ? "text-game-ink-soft" : ""}`}
                    >
                      <span className="font-semibold">{text.calendarRound(r.round, r.hours)}</span>
                      {known && (
                        <span className="text-game-ink-soft">
                          {text.calendarEnds(text.when(r.endsAt))}
                        </span>
                      )}
                      {r.state !== "upcoming" && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${r.state === "current" ? "bg-game-action text-white ring-game-action" : "text-game-ink-soft ring-game-edge-strong"}`}
                        >
                          {r.state === "current" ? text.calendarCurrent : text.calendarPast}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
                {/* Before the launch, the creator reads it in the settings, for the start chosen. */}
                {deadline && status.phase !== "over" && (open || !isOwner) && (
                  <p className="text-sm text-game-ink-soft">
                    {text.mercatoDeadline(text.when(deadline))}
                  </p>
                )}
              </section>
            )}

            {!open && !league.isPublic && (
              <section aria-labelledby="invite" className="flex flex-col gap-2">
                <h2 id="invite" className={SECTION_TITLE}>
                  {text.inviteTitle}
                </h2>
                {count >= mercato.target ? (
                  <p
                    role="status"
                    className="rounded-2xl bg-game-card px-3.5 py-3 text-sm font-semibold text-game-ink ring-1 ring-game-line"
                  >
                    {text.inviteFull}
                  </p>
                ) : (
                  <ShareInvite
                    code={league.inviteCode}
                    leagueName={league.name}
                    path={`/manager/rejoindre?code=${league.inviteCode}`}
                    shareText={text.shareText(league.name)}
                  />
                )}
              </section>
            )}

            <nav aria-label={text.screens}>
              <ul className="grid grid-cols-2 gap-2">
                {leagueScreens(league.id, {
                  open,
                  // « Bilan du mercato » and the end of the season link to it already: one link only.
                  over: closed && !stagedHead?.mercato && !stagedHead?.end,
                  // The end of the season links to the team already.
                  team: !stagedHead?.end,
                  lastPoints: season === "error" ? null : season.lastPoints,
                }).map((screen) => (
                  <li key={screen.href} className="flex">
                    <Link
                      href={screen.href}
                      className="flex min-h-14 w-full items-center gap-2.5 rounded-2xl bg-game-card px-3 py-2 text-game-ink ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-9 flex-none items-center justify-center rounded-full bg-game-tile text-lg"
                      >
                        {screenIcon(screen.href)}
                      </span>
                      <span className="min-w-0 break-words text-sm leading-tight font-extrabold">
                        {screen.label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <section aria-labelledby="participants" className="flex flex-col gap-2">
              <h2 id="participants" className={SECTION_TITLE}>
                {text.participants}
              </h2>
              <ol aria-labelledby="participants" className="flex flex-col gap-1.5">
                {league.participants.map((p) => (
                  <li
                    key={p.userId}
                    className={`flex min-h-12 items-center gap-3 rounded-2xl px-3.5 ring-1 ${p.userId === ports.userId ? "bg-game-tile ring-2 ring-game-gold-stroke" : "bg-game-card ring-game-line"}`}
                  >
                    <PlayerHead outfit={p.outfit} mine={p.userId === ports.userId} />
                    <span className="flex min-w-0 flex-1 flex-col py-1.5">
                      {/* The creator replaces an inactive player from their name (#1984), the
                          admin anyone: only when the database would accept it (#2263). */}
                      {replaceable.has(p.userId) && p.userId !== ports.userId ? (
                        <Link
                          href={`/manager/${league.id}/remplacer?joueur=${encodeURIComponent(p.userId)}`}
                          aria-label={text.replace.other(p.pseudo)}
                          className="break-words font-semibold underline decoration-game-edge-strong underline-offset-4 focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
                        >
                          {p.pseudo}
                        </Link>
                      ) : (
                        <span className="break-words font-semibold">{p.pseudo}</span>
                      )}
                      {takenFrom.has(p.userId) && (
                        <span className="text-xs text-game-ink-soft">
                          {text.replace.takeover(
                            takenFrom.get(p.userId)!.fromPseudo,
                            text.day(takenFrom.get(p.userId)!.at),
                          )}
                        </span>
                      )}
                    </span>
                    {p.userId === league.ownerId && (
                      <span className="rounded-full px-2 py-0.5 text-xs font-bold text-game-gold-text ring-1 ring-game-gold-stroke">
                        {text.adminBadge}
                      </span>
                    )}
                  </li>
                ))}
                {Array.from({ length: mercato.emptyTeams }, (_, i) => (
                  <li
                    key={`empty-${i}`}
                    className="flex min-h-12 items-center gap-3 rounded-2xl bg-game-card px-3.5 ring-1 ring-game-line"
                  >
                    <PlayerHead outfit={DEFAULT_OUTFIT} />
                    <span className="flex min-w-0 flex-1 flex-col py-1.5">
                      <span className="break-words font-semibold">{text.playerLeft}</span>
                      <span className="text-xs text-game-ink-soft">{text.emptyTeam}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <section aria-labelledby="rules" className="flex flex-col gap-2">
              <h2 id="rules" className={SECTION_TITLE}>
                {text.rules}
              </h2>
              <LeagueRulesSheet
                rules={{
                  budget: rules.budget,
                  minTeamSize: rules.minTeamSize,
                  lineup: rules.lineup,
                  tablesDivisor: rules.tablesDivisor,
                  bonuses: rules.bonuses,
                }}
                gameSeason={gameSeason}
                season={
                  format
                    ? text.formatSentence(format.legs, format.duelDays, format.bonusDays)
                    : text.competitions(league.competitions.length)
                }
              />
            </section>

            {/* Once open, a player gets replaced, the creator too (#1984); before, one leaves
                (#1983) and the creator deletes the league instead (#1985). */}
            {open ? (
              <ReplacementBlock
                leagueId={league.id}
                userId={ports.userId}
                place={myPlace}
                now={now}
              />
            ) : isOwner ? (
              <section aria-label={text.remove.button} className="flex flex-col gap-2">
                <DeleteManagerLeagueForm
                  leagueId={league.id}
                  leagueName={league.name}
                  others={league.memberCount - 1}
                />
              </section>
            ) : (
              <section aria-label={text.leave.button} className="flex flex-col gap-2">
                <LeaveManagerLeagueForm
                  leagueId={league.id}
                  leagueName={league.name}
                  isPublic={league.isPublic}
                />
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

/** The line icon of a league screen, by the end of its link. */
function screenIcon(href: string): ReactElement {
  if (href.endsWith("/catalogue")) return <Target />;
  if (href.endsWith("/equipe")) return <IdCard />;
  if (href.endsWith("/alignement")) return <Runner />;
  if (href.endsWith("/journee")) return <Calendar />;
  if (href.endsWith("/classement")) return <Cup />;
  if (href.includes("/points/")) return <Bars />;
  if (href.endsWith("/mercato")) return <Book />;
  return <Flag />;
}

/**
 * The screens of the league, each one a link (#926): the mercato catalogue first, the matchday
 * and the standings once the mercato opened, the last points once there are some, the mercato
 * read again round by round once it is over (#1089).
 */
function leagueScreens(
  leagueId: string,
  {
    open,
    over,
    team,
    lastPoints,
  }: { open: boolean; over: boolean; team: boolean; lastPoints: string | null },
): { href: string; label: string }[] {
  const base = `/manager/${leagueId}`;
  return [
    { href: `${base}/catalogue`, label: text.catalogueLink },
    ...(team ? [{ href: `${base}/equipe`, label: messages.team.link }] : []),
    { href: `${base}/alignement`, label: messages.lineup.link },
    ...(open
      ? [
          { href: `${base}/journee`, label: messages.managerChampionship.matchdayLink },
          { href: `${base}/classement`, label: messages.managerChampionship.standingsLink },
        ]
      : []),
    ...(lastPoints
      ? [{ href: `${base}/points/${lastPoints}`, label: messages.managerHome.lastPoints }]
      : []),
    ...(over ? [{ href: `${base}/mercato`, label: messages.mercatoReview.title }] : []),
  ];
}

/**
 * The player's own place to hand over, who took over which team (#1984) and whose place the
 * player may hand over (#2263); their error hides neither the league nor « Me faire remplacer ».
 */
async function replacementState(
  leagueId: string,
  userId: string,
): Promise<[ReplacementPlace | null, Takeover[], Set<string>]> {
  const ports = await replacementPorts();
  return Promise.all([
    getReplacementPlace(ports)
      .execute({ leagueId, leavingId: userId })
      .catch(() => null),
    listTakeovers(ports)
      .execute({ leagueId })
      .catch(() => []),
    listReplaceable(ports)
      .execute({ leagueId })
      .catch(() => new Set<string>()),
  ]);
}

/** The feed of the league (#875); its own error does not hide the league. */
async function leagueFeed(leagueId: string): Promise<FeedGroup[] | "error"> {
  try {
    const feed = createSupabaseManagerFeedRepository(await getSessionClient());
    return await getManagerFeed({ feed }).execute({ leagueId });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return "error";
  }
}

/** The head of the « Saison » tab (#1169); its own error does not hide the league. */
async function seasonHead(
  ports: Awaited<ReturnType<typeof managerPorts>>,
  leagueId: string,
  now: Date,
): Promise<SeasonHead | "error"> {
  try {
    const client = await getSessionClient();
    return await getSeasonHead({
      ...ports,
      season: createSupabaseManagerSeasonRepository(client),
      lineups: createSupabaseManagerLineups(client),
      bids: createSupabaseManagerBids(client),
      catalogue: createSupabaseManagerCatalogue(client),
      duels: createSupabaseManagerDuelRepository(client),
      events: createSupabaseEventReader(client),
    }).execute({ leagueId, now: now.toISOString() });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return "error";
  }
}

/** The rounds of the rules in force (#2509); their own error does not hide the league. */
async function frenchTrackRounds(): Promise<RoundRules | "error"> {
  try {
    const rules = createSupabaseManagerRuleRepository(await getSessionClient());
    return (await getManagerRules({ rules }).execute()).rules.rounds;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return "error";
  }
}

/** The season of the league (#774); its own error does not hide the league. */
async function leagueSeason(
  ports: Awaited<ReturnType<typeof managerPorts>>,
  leagueId: string,
  now: Date,
): Promise<MySeason | "error"> {
  try {
    const client = await getSessionClient();
    return await getManagerSeason({
      ...ports,
      season: createSupabaseManagerSeasonRepository(client),
      lineups: createSupabaseManagerLineups(client),
    }).execute({ leagueId, now: now.toISOString() });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    // Outside the league, the league itself answers « not found ».
    return "error";
  }
}

export default withSuspension(ManagerLeaguePage);
