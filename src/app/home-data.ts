import { getChampionshipHomeCard } from "@/application/championship-home";
import { getClubNotices, type ClubNotice } from "@/application/club-notices";
import { UseCaseError } from "@/application/errors";
import { getHomeChallenge } from "@/application/frenchtrack";
import { getFunFacts } from "@/application/fun-facts";
import { getMyPlacedPredictions, myToPlay } from "@/application/my-predictions";
import { getProfile } from "@/application/get-profile";
import { listEvents } from "@/application/list-events";
import { countPredictions, listMyPredictions } from "@/application/list-my-predictions";
import { listMyPodiumGaps } from "@/application/save-prediction";
import { askToCompleteProfile } from "@/application/profile-reminder";
import { listMySeasons } from "@/application/manager-home";
import { listMyManagerLeagues } from "@/application/manager-leagues";
import { getMyLeagueEvenings } from "@/application/rankings";
import type { PlayerHomeProps } from "@/components/home/player-home";
import type { Bib } from "@/domain/bib";
import { animalOrHare } from "@/domain/band";
import type { DisciplineFamily } from "@/domain/discipline";
import { competitionDay } from "@/domain/competition";
import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import { challengeSeasonOf } from "@/domain/frenchtrack";
import type { FunFact } from "@/domain/fun-facts";
import { eveningNews, mainLeague, nextAction } from "@/domain/home";
import { getOpenExpressEvening } from "@/application/manager-express-team";
import { managerTodos } from "@/domain/manager-home-todo";
import {
  createSupabaseChampionshipHomeRepository,
  createSupabaseClubNoticeRepository,
  createSupabaseFrenchTrackRepository,
  createSupabaseFunFactRepository,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseExpressTeamRepository,
  createSupabaseManagerLeagueRepository,
  createSupabaseManagerLineups,
  createSupabaseManagerSeasonRepository,
  createSupabaseOutfitRepository,
  createSupabasePlayerDetailsRepository,
  createSupabasePredictionRepository,
  createSupabaseProfileReminderRepository,
} from "@/infra";
import { playerName } from "@/components/manager/player-name";

import {
  currentCompetition,
  loadCompetitions,
  loadMyLeagues,
  loadSeasonCutover,
  playerCompetitions,
} from "./competition";
import { loadFamilies } from "./event-cards";
import { loadMyScope, myPredictionsReader } from "./my-predictions-data";
import { gameFunFacts } from "./fun-facts";
import { readOr } from "./read-or";
import { loadJokersInPlay } from "./jokers-in-play";
import { loadScale } from "./scale";
import { getSessionClient, getSessionProfiles } from "./session";
import { publicEventReader } from "./public-data";
import { playerRanking } from "./player-ranking";
import { loadEveningCard } from "./profil/soiree/evening-card-data";

/** Everything the signed-in player's home shows (#526); each part empty when it cannot be read. */
export type PlayerHome = Omit<
  PlayerHomeProps,
  "now" | "exactPoints" | "perfectPoints" | "completeProfile" | "funFact" | "community"
> & {
  clubNotices: ClubNotice[];
  /** « Le saviez-vous ? » (#766), in the order of the day; empty when off or unreadable. */
  funFacts: FunFact[];
  /**
   * The « Complète ton profil » card (#540). `ask` is false once the profile is complete or while
   * « Plus tard » hides it; the card stays mounted so its confirmation survives the save (#889).
   */
  completeProfile: {
    ask: boolean;
    firstPodium: boolean;
    bib: Bib;
    outfit: Outfit;
    pseudo: string;
  };
};

async function safely<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

export async function loadPlayerHome(userId: string, now: Date): Promise<PlayerHome | null> {
  const client = await getSessionClient();
  const profiles = await getSessionProfiles();
  const profile = await safely(() => getProfile({ profiles }).execute({ userId }));
  if (!profile) return null;

  const [choices, leagues, lists] = await Promise.all([
    playerCompetitions(),
    loadMyLeagues(),
    loadCompetitions(),
  ]);
  const competition = await currentCompetition(choices.preferred);
  const ranking = playerRanking(client);
  const predictions = createSupabasePredictionRepository(client);
  const leagueRepository = createSupabaseLeagueRepository(client);
  // The competitions still to come or under way other than the one shown: their finals can be
  // predicted too (they count in the general ranking), one read each.
  const extra = [...choices.mine, ...choices.others].filter((c) => c.slug !== competition.slug);
  const listed = [...lists.coming, ...lists.past].map((c) => c.slug);

  const [
    events,
    mine,
    evenings,
    clubNotices,
    predictionCount,
    askProfile,
    scale,
    challenge,
    extraEvents,
    championship,
    outfit,
    gaps,
  ] = await Promise.all([
    safely(() =>
      listEvents({ events: publicEventReader() }).execute({
        competitionSlug: competition.slug,
      }),
    ),
    safely(() =>
      listMyPredictions({ predictions }).execute({ userId, competitionSlug: competition.slug }),
    ),
    safely(() =>
      getMyLeagueEvenings({
        ranking,
        leagues: leagueRepository,
        jokers: createSupabaseLeagueJokerRepository(client),
      }).execute({ userId, today: competitionDay(now.toISOString()), leagues }),
    ),
    safely(() => getClubNotices({ notices: createSupabaseClubNoticeRepository(client) }).execute()),
    safely(() =>
      countPredictions({ predictions }).execute({
        userId,
        competitionSlugs: [...new Set([competition.slug, ...listed])],
      }),
    ),
    safely(() =>
      askToCompleteProfile({
        details: createSupabasePlayerDetailsRepository(client),
        reminders: createSupabaseProfileReminderRepository(client),
      }).execute({ userId, now }),
    ),
    loadScale(),
    safely(async () =>
      getHomeChallenge({ frenchTrack: createSupabaseFrenchTrackRepository(client) }).execute({
        year: challengeSeasonOf(now.toISOString(), await loadSeasonCutover()),
        now,
      }),
    ),
    Promise.all(
      extra.map(async (c) => ({
        slug: c.slug,
        inLeagues: choices.mine.some((m) => m.slug === c.slug),
        events:
          (await safely(() =>
            listEvents({ events: publicEventReader() }).execute({ competitionSlug: c.slug }),
          )) ?? [],
      })),
    ),
    // The card of the championship games (#2345): one read of the player's own data.
    readOr(
      "home championship games",
      getChampionshipHomeCard({
        championshipHome: createSupabaseChampionshipHomeRepository(client),
      }).execute({ now }),
      null,
    ),
    safely(() => createSupabaseOutfitRepository(client).find(userId)),
    safely(() => listMyPodiumGaps({ predictions }).execute({ userId })),
  ]);

  const slugOf = new Map<string, string>();
  for (const e of events ?? []) slugOf.set(e.id, competition.slug);
  for (const c of extraEvents) for (const e of c.events) slugOf.set(e.id, c.slug);
  const shownInLeagues = choices.mine.some((m) => m.slug === competition.slug);
  const inLeagues = [
    ...(shownInLeagues ? (events ?? []) : []),
    ...extraEvents.filter((c) => c.inLeagues).flatMap((c) => c.events),
  ];
  const outside = [
    ...(shownInLeagues ? [] : (events ?? [])),
    ...extraEvents.filter((c) => !c.inLeagues).flatMap((c) => c.events),
  ];
  const predictedByOthers = await Promise.all(
    extraEvents
      .filter((c) => c.events.length > 0)
      .map((c) =>
        safely(() =>
          listMyPredictions({ predictions }).execute({ userId, competitionSlug: c.slug }),
        ),
      ),
  );
  const predicted = new Set(
    [...(mine ?? []), ...predictedByOthers.flatMap((p) => p ?? [])].map((p) => p.eventId),
  );
  // A podium an athlete left is to do again (#3050).
  for (const gap of gaps ?? []) predicted.delete(gap.eventId);
  const action = nextAction({
    events: inLeagues,
    otherEvents: outside,
    competitionOf: (id) => slugOf.get(id) ?? "",
    predicted,
    competitions: lists.coming,
    now,
  });

  const day = competitionDay(now.toISOString());
  const jokers = await loadJokersInPlay();
  const funFacts = await safely(() =>
    getFunFacts({ facts: createSupabaseFunFactRepository(client) }).execute({
      today: {
        day,
        competitions: [...lists.coming, ...lists.past],
        disciplines: (events ?? [])
          .filter((e) => competitionDay(e.startsAt) === day)
          .map((e) => e.discipline),
      },
      gameFacts: gameFunFacts(scale, jokers),
    }),
  );

  // « À jouer » (#1495): the evening card of « Mes pronos », the same reads and the same
  // calculation; null when nothing is to play or the reads fail (the next action card stays).
  const [scope, placedEvenings] = await Promise.all([
    loadMyScope(userId),
    safely(async () =>
      getMyPlacedPredictions({ reader: await myPredictionsReader() }).execute({ userId }),
    ),
  ]);
  const toPlay =
    scope && placedEvenings
      ? myToPlay(
          scope.finals,
          placedEvenings.flatMap((e) => e.lines),
          now,
          scope,
        )
      : null;
  const evening = toPlay?.evening
    ? {
        evening: toPlay.evening,
        others: toPlay.total - toPlay.evening.finals.filter((f) => !f.placed).length,
        scope: toPlay,
        gaps: scope!.finals.filter((f) => f.gaps),
      }
    : null;

  // « Manager » (#1988): the same reads and calculation as the Manager tab; none when unreadable.
  const managerTodo = await safely(async () => {
    const managerLeagues = createSupabaseManagerLeagueRepository(client);
    const mine = await listMyManagerLeagues({ managerLeagues }).execute();
    if (mine.length === 0) return [];
    const seasons = await listMySeasons({
      managerLeagues,
      userId,
      season: createSupabaseManagerSeasonRepository(client),
      lineups: createSupabaseManagerLineups(client),
    }).execute({ now: now.toISOString() });
    return managerTodos(
      seasons.flatMap((season) => {
        const league = mine.find((l) => l.id === season.leagueId);
        return league
          ? [
              {
                leagueId: league.id,
                leagueName: league.name,
                step: season.step,
                mercato: season.mercato,
                lineup: season.lineup,
                round: season.round,
                opponent: season.next ? playerName(season.next.opponent) : null,
              },
            ]
          : [];
      }),
      now.toISOString(),
    );
  });

  // The open Manager express evening (#2042): a line of « Manager », even without a Manager league.
  const managerExpress = await safely(() =>
    getOpenExpressEvening({ teams: createSupabaseExpressTeamRepository(client, userId) }).execute(
      true,
    ),
  );

  // « Partager ma soirée » (#1353): only the player's own lines, the image reads the rest.
  const eveningCard = await loadEveningCard(
    { userId, pseudo: profile.pseudo, bib: profile.bib },
    now,
    true,
  );

  const families = eveningCard?.best ? await loadFamilies() : new Map<string, DisciplineFamily>();

  const friends = leagues.flatMap((league) => {
    const recap = evenings?.[league.id];
    return recap
      ? [{ id: league.id, name: league.name, recap, news: eveningNews(recap, day) }]
      : [];
  });

  return {
    clubNotices: clubNotices ?? [],
    funFacts: funFacts ?? [],
    pseudo: profile.pseudo,
    // When it cannot be read, the steps stay hidden rather than shown to a seasoned player.
    isNew: predictionCount === 0,
    completeProfile: {
      ask: Boolean(askProfile),
      // Not « posé » while an athlete of it is to replace (#3050).
      firstPodium: predictionCount === 1 && !gaps?.length,
      bib: profile.bib,
      outfit: outfit ?? { ...DEFAULT_OUTFIT, ...profile.bib, patternColor: profile.bib.color },
      pseudo: profile.pseudo,
    },
    action,
    evening,
    shareEvening: eveningCard !== null,
    // « Hier soir » (#805): from the morning after an evening played; tonight, only the share button.
    morningRecap: eveningCard !== null && eveningCard.evening < day ? eveningCard : null,
    morningRecapAnimal: animalOrHare(
      eveningCard?.best ? families.get(eveningCard.best.discipline) : null,
    ),
    managerTodo: managerTodo ?? [],
    managerExpress: managerExpress ?? null,
    championship,
    competitionSlug:
      (action && "final" in action && slugOf.get(action.final.id)) || competition.slug,
    friends: leagues.length > 0 ? { leagues: friends, initialId: mainLeague(friends) } : null,
    challenge: challenge && {
      slug: challenge.slug,
      discipline: challenge.discipline,
      gender: challenge.gender,
      open: Date.parse(challenge.lockAt) > now.getTime(),
      points: challenge.points,
      mine: challenge.mine,
      verdict: challenge.verdict,
    },
  };
}
