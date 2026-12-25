import { getEventConsensus } from "@/application/consensus";
import { UseCaseError } from "@/application/errors";
import { getMyPoints } from "@/application/get-my-points";
import { listMyLeagues, type League } from "@/application/leagues";
import { getNewPersonalBest } from "@/application/personal-bests";
import { getMyPredictionsToDo } from "@/application/my-predictions";
import { getMyEventStandings, type MyEventStandings } from "@/application/rankings";
import { getMyPrediction } from "@/application/save-prediction";
import { Community, type CommunityView } from "@/components/final-result/community";
import { LeagueRows, type LeagueRow } from "@/components/final-result/league-rows";
import { MyResult, NoResult, type MyResultLine } from "@/components/final-result/my-result";
import { ErrorNotice } from "@/components/error-notice";
import { PersonalBestBanner } from "@/components/personal-bests/personal-best-banner";
import type { Consensus } from "@/domain/consensus";
import type { EventDetail } from "@/domain/event";
import { eventPointsStats, pointsBreakdown, type BreakdownLine } from "@/domain/event-result";
import { originalPick, placeFavourites } from "@/domain/final-result";
import { isPredictionJoker } from "@/domain/league-jokers";
import { pickHits, pickPlaces } from "@/domain/prediction-history";
import {
  createSupabaseConsensusRepository,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseMyFinalsReader,
  createSupabaseMyPredictionsReader,
  createSupabasePointsRepository,
  createSupabasePredictionRepository,
  type CurrentUser,
} from "@/infra";

import { messages } from "../../messages.fr";
import { breakdownRules } from "../../points-labels";
import { playerRanking } from "../../player-ranking";
import { readOr } from "../../read-or";
import { loadScale } from "../../scale";
import { getSessionClient } from "../../session";
import { nameOfAthlete } from "./final-result-names";
import { leagueSheetAction } from "./sheet-action";

const text = messages.finalResult;

/** An error notice keeps the app's colours on the night of the game direction. */
function BlockError({ slug, message }: { slug: string; message: string }) {
  return (
    <div className="text-foreground">
      <ErrorNotice retryHref={`/epreuves/${slug}`} message={message} />
    </div>
  );
}

/** Each block reads on its own: one that cannot be read shows its error, the others stay. */
async function attempt<T>(read: () => Promise<T>): Promise<T | "error"> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

function lineLabel(line: BreakdownLine): string {
  const words = text.mine.lines;
  switch (line.kind) {
    case "exact":
      return words.exact(line.slot);
    case "on_podium":
      return words.misplaced(line.count);
    case "perfect_podium":
      return words.perfect;
    case "flair":
      return words.flair;
    case "odds":
      return words.odds;
    case "mark":
      return words.marks;
  }
}

/** « Ton résultat »: my podium against the result, my points and where they come from. */
async function MyResultBlock({
  event,
  slug,
  user,
  standings,
  leagues,
}: {
  event: EventDetail;
  slug: string;
  user: CurrentUser;
  standings: MyEventStandings | "error";
  leagues: League[];
}) {
  const loaded = await attempt(async () => {
    const client = await getSessionClient();
    const [mine, points, scale, personalBest] = await Promise.all([
      getMyPrediction({ predictions: createSupabasePredictionRepository(client) }).execute({
        userId: user.userId,
        eventId: event.id,
      }),
      getMyPoints({ points: createSupabasePointsRepository(client) }).execute({
        userId: user.userId,
        competitionSlug: event.competitionSlug ?? "",
      }),
      loadScale(event.competitionSlug ?? undefined),
      // « PB ! » (#1828): on its own, a PB that cannot be read only hides the banner.
      readOr(
        "new personal best",
        getNewPersonalBest({ finals: createSupabaseMyFinalsReader(client) }).execute({
          eventId: event.id,
        }),
        null,
      ),
    ]);
    const next = mine
      ? null
      : (
          await getMyPredictionsToDo({
            reader: createSupabaseMyPredictionsReader(client),
          }).execute({ userId: user.userId })
        )[0];
    return {
      mine,
      points: points.events.find((e) => e.eventId === event.id) ?? null,
      scale,
      next,
      personalBest,
    };
  });
  if (loaded === "error")
    return <BlockError slug={slug} message={messages.errors.POINTS_UNAVAILABLE} />;
  const { mine, points, scale, next, personalBest } = loaded;
  if (!mine) return <NoResult nextHref={next ? `/epreuves/${next.eventSlug}` : null} />;

  const nameOf = nameOfAthlete(event);
  const podium = [mine.podium.first, mine.podium.second, mine.podium.third];
  const hits = pickHits(mine.podium, event.results);
  const places = pickPlaces(mine.podium, event.results);
  const picks = podium.map((id, i) => ({
    name: nameOf(id),
    hit: hits[i] === "pending" ? ("missed" as const) : hits[i]!,
    finished: places[i] ?? null,
  }));
  const detail = points && pointsBreakdown(points, breakdownRules(scale));
  const lines: MyResultLine[] = detail
    ? detail.lines.length > 0
      ? detail.lines.map((line) => ({ label: lineLabel(line), points: line.points }))
      : [{ label: text.mine.lines.none, points: null }]
    : [];
  // A joker shows what it changed in its league: the points there against the general ones.
  const jokers: MyResultLine[] =
    standings === "error" || !points
      ? []
      : Object.entries(standings.jokers).flatMap(([leagueId, joker]) => {
          const league = leagues.find((l) => l.id === leagueId);
          if (!league || !isPredictionJoker(joker)) return [];
          const there = standings.leagues[leagueId]?.points;
          const change = there === undefined ? 0 : there - points.points;
          return [
            {
              label: text.mine.joker(messages.leagueJokers.name[joker], league.name),
              points: change === 0 ? null : change,
            },
          ];
        });
  return (
    <>
      {personalBest && <PersonalBestBanner {...personalBest} />}
      <MyResult points={points?.points ?? null} picks={picks} lines={lines} jokers={jokers} />
    </>
  );
}

function communityOf(
  consensus: Consensus,
  event: EventDetail,
  standings: MyEventStandings | "error",
  userId: string,
): CommunityView {
  const nameOf = nameOfAthlete(event);
  const original = originalPick(consensus);
  return {
    total: consensus.total,
    places: placeFavourites(consensus, event.results).map((p) => ({
      ...p,
      name: nameOf(p.athleteId),
    })),
    perfectPercent: consensus.perfect?.percent ?? 0,
    original: original && { ...original, name: nameOf(original.athleteId) },
    ranges: standings === "error" ? [] : eventPointsStats(standings.scores, userId).ranges,
  };
}

/**
 * The page of a final once its result is in (#1453), under the official podium: « Ton résultat »,
 * my place in each of my leagues (a sheet per league, read when it opens) and among all, then what
 * the community played. Nothing here depends on a league chosen in the URL any more.
 */
export async function FinalResultSection({
  event,
  slug,
  user,
}: {
  event: EventDetail;
  slug: string;
  user: CurrentUser;
}) {
  const competitionSlug = event.competitionSlug ?? "";
  const [leagues, consensus] = await Promise.all([
    attempt(async () =>
      listMyLeagues({
        leagues: createSupabaseLeagueRepository(await getSessionClient()),
      }).execute(),
    ),
    attempt(async () =>
      getEventConsensus({
        consensus: createSupabaseConsensusRepository(await getSessionClient()),
      }).execute({ eventId: event.id, leagueIds: [], official: event.results }),
    ),
  ]);
  const myLeagues = leagues === "error" ? [] : leagues;
  const standings = await attempt(async () => {
    const client = await getSessionClient();
    return getMyEventStandings({
      ranking: playerRanking(client),
      leagues: createSupabaseLeagueRepository(client),
      jokers: createSupabaseLeagueJokerRepository(client),
    }).execute({ userId: user.userId, eventId: event.id, competitionSlug, leagues: myLeagues });
  });

  const rows: LeagueRow[] =
    standings === "error"
      ? []
      : [
          ...myLeagues.flatMap((league) => {
            const standing = standings.leagues[league.id];
            return standing ? [{ id: league.id, name: league.name, ...standing }] : [];
          }),
          ...(standings.all ? [{ id: null, name: text.leagues.all, ...standings.all }] : []),
        ];

  return (
    <div className="flex flex-col gap-6">
      <MyResultBlock
        event={event}
        slug={slug}
        user={user}
        standings={standings}
        leagues={myLeagues}
      />
      {standings === "error" || leagues === "error" ? (
        <BlockError slug={slug} message={messages.errors.REVEAL_UNAVAILABLE} />
      ) : (
        rows.length > 0 && <LeagueRows rows={rows} load={leagueSheetAction.bind(null, slug)} />
      )}
      {consensus === "error" ? (
        <BlockError slug={slug} message={messages.errors.REVEAL_UNAVAILABLE} />
      ) : (
        <Community view={communityOf(consensus.consensus, event, standings, user.userId)} />
      )}
    </div>
  );
}
