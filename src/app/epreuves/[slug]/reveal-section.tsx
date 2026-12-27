import Link from "next/link";

import { getEventConsensus, type EventConsensus } from "@/application/consensus";
import { UseCaseError } from "@/application/errors";
import { listMyLeagues, type League } from "@/application/leagues";
import {
  ALL_PLAYERS,
  listEventPredictions,
  revealFilter,
  type EventReveal,
  type RevealedPrediction,
} from "@/application/reveal";
import { Eye, Lock } from "@/components/game/icons";
import { buttonVariants } from "@/components/ui/button";
import { ErrorNotice } from "@/components/error-notice";
import { ReactionBar, ReactionSummary } from "@/components/reveal/reaction-bar";
import { ConsensusBlock } from "@/components/reveal/consensus-block";
import { RevealedPredictionCard } from "@/components/reveal/revealed-prediction-card";
import type { EventDetail } from "@/domain/event";
import { OTHER_ATHLETE } from "@/domain/podium-draft";
import { reactionCounts, type Reaction } from "@/domain/reveal";
import type { PredictionJoker } from "@/domain/league-jokers";
import {
  createSupabaseConsensusRepository,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseRevealRepository,
  type CurrentUser,
} from "@/infra";

import { messages } from "../../messages.fr";
import { getSessionClient } from "../../session";

import { reactAction } from "./react-action";

async function load(
  event: EventDetail,
  requested: string | undefined,
): Promise<
  | (EventReveal &
      EventConsensus & {
        leagues: League[];
        leagueId?: string;
        /** The joker each member played on the event in the league shown (#1090). */
        jokers: Map<string, PredictionJoker>;
      })
  | "error"
> {
  try {
    const client = await getSessionClient();
    const leagueRepository = createSupabaseLeagueRepository(client);
    const leagues = await listMyLeagues({ leagues: leagueRepository }).execute();
    const leagueIds = leagues.map((league) => league.id);
    const leagueId = revealFilter(requested, leagueIds);
    const [reveal, consensus, plays] = await Promise.all([
      listEventPredictions({
        reveal: createSupabaseRevealRepository(client),
        leagues: leagueRepository,
      }).execute({ eventId: event.id, leagueId }),
      getEventConsensus({
        consensus: createSupabaseConsensusRepository(client),
      }).execute({
        eventId: event.id,
        leagueId,
        leagueIds,
        official: event.results,
      }),
      leagueId ? createSupabaseLeagueJokerRepository(client).plays(leagueId) : [],
    ]);
    const jokers = new Map(
      plays.filter((p) => p.eventId === event.id).map((p) => [p.userId, p.joker] as const),
    );
    return {
      ...reveal,
      ...consensus,
      leagues,
      leagueId,
      jokers,
    };
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

/**
 * Once the event is locked: what the players predicted (#680), with a filter on each of my leagues,
 * opened on my first league (#984), until the result is in: then the page of the final takes over
 * (#1453). A league shows its members' podiums; « Tous » only what they predicted, never the list.
 * `ligue`: the filter asked in the URL, a league id or « tous ».
 */
export async function RevealSection({
  event,
  slug,
  user,
  ligue,
}: {
  event: EventDetail;
  slug: string;
  user: CurrentUser;
  ligue?: string;
}) {
  const base = `/epreuves/${slug}`;
  const loaded = await load(event, ligue);
  if (loaded === "error") {
    return (
      <div className="mx-4">
        <ErrorNotice
          retryHref={ligue ? `${base}?ligue=${ligue}` : base}
          message={messages.errors.REVEAL_UNAVAILABLE}
        />
      </div>
    );
  }

  const { predictions, consensus, counts, leagues, leagueId, jokers } = loaded;
  const names = new Map(event.entries.map((entry) => [entry.athleteId, entry.name]));
  names.set(OTHER_ATHLETE, messages.picker.other);
  const nameOf = (athleteId: string) => names.get(athleteId) ?? "?";
  const tabs = [
    {
      href: `${base}?ligue=${ALL_PLAYERS}`,
      label: messages.reveal.all,
      count: counts.all,
      current: !leagueId,
    },
    ...leagues.map((league) => ({
      href: `${base}?ligue=${league.id}`,
      label: league.name,
      count: counts.leagues[league.id] ?? 0,
      current: league.id === leagueId,
    })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="mx-4 flex items-baseline justify-between gap-3">
        <h2 className="font-game text-2xl leading-none font-black uppercase text-game-ink">
          {messages.reveal.title}
        </h2>
        <span className="text-sm text-game-ink-muted">
          {messages.reveal.count(predictions.length)}
        </span>
      </div>
      {leagues.length > 0 && (
        <nav aria-label={messages.reveal.filtersLabel} className="overflow-x-auto px-4">
          <ul className="flex gap-2">
            {tabs.map((tab) => (
              <li key={tab.href} className="shrink-0">
                <Link
                  href={tab.href}
                  scroll={false}
                  aria-current={tab.current ? "page" : undefined}
                  className={`flex min-h-11 max-w-56 items-center rounded-full border px-4 text-sm font-semibold ${
                    tab.current
                      ? "border-game-tab bg-game-tab text-game-tab-ink"
                      : "border-game-edge bg-game-card text-game-ink"
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  <span className="shrink-0 whitespace-pre font-mono tabular-nums">
                    {messages.reveal.tabCount(tab.count)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {consensus.total > 0 && (
        <ConsensusBlock consensus={consensus} nameOf={nameOf} official={event.results} />
      )}
      {predictions.length === 0 ? (
        <div className="mx-4 flex flex-col items-center gap-2 rounded-card bg-game-inset p-6 text-center text-game-ink">
          <Eye className="size-9 text-game-ink-muted" />
          <p className="font-bold">
            {leagueId ? messages.reveal.emptyLeague : messages.reveal.emptyAll}
          </p>
          <p className="text-sm text-game-ink-soft">{messages.reveal.emptyText}</p>
          <Link href="/competitions" className={`${buttonVariants()} mt-2`}>
            {messages.reveal.seeEvents}
          </Link>
        </div>
      ) : !leagueId ? (
        <p className="mx-4 rounded-card bg-game-inset p-4 text-sm text-game-ink-soft">
          {leagues.length > 0
            ? messages.pointsStats.leaguesHint
            : messages.pointsStats.noLeagueHint}
        </p>
      ) : (
        <PredictionList
          predictions={predictions}
          slug={slug}
          user={user}
          nameOf={nameOf}
          jokers={jokers}
        />
      )}
    </div>
  );
}

/** The reactions of a revealed podium (mine: only the counts). */
function Reactions({
  prediction,
  slug,
  user,
}: {
  prediction: RevealedPrediction;
  slug: string;
  user: CurrentUser;
}) {
  const counts = reactionCounts(prediction.reactions.map((r) => r.reaction));
  if (prediction.userId === user.userId) return <ReactionSummary counts={counts} />;
  const mine: Reaction | null =
    prediction.reactions.find((r) => r.userId === user.userId)?.reaction ?? null;
  return (
    <ReactionBar
      slug={slug}
      predictionId={prediction.predictionId}
      pseudo={prediction.pseudo}
      counts={Object.fromEntries(counts.map((c) => [c.reaction, c.count]))}
      mine={mine}
      react={reactAction}
    />
  );
}

/** The revealed podiums of a league before the result, each with its reactions. */
function PredictionList({
  predictions,
  slug,
  user,
  nameOf,
  jokers,
}: {
  predictions: RevealedPrediction[];
  slug: string;
  user: CurrentUser;
  nameOf: (athleteId: string) => string;
  jokers: Map<string, PredictionJoker>;
}) {
  return (
    <ul className="mx-4 flex flex-col gap-2.5">
      {predictions.map((prediction) => {
        const joker = jokers.get(prediction.userId);
        return (
          <RevealedPredictionCard
            key={prediction.predictionId}
            pseudo={prediction.pseudo}
            outfit={prediction.outfit}
            podium={prediction.podium}
            joker={joker ? messages.leagueJokers.name[joker] : null}
            mine={prediction.userId === user.userId}
            flair={prediction.score?.reasons.some((r) => r.kind === "flair") ?? false}
            nameOf={nameOf}
          >
            <Reactions prediction={prediction} slug={slug} user={user} />
          </RevealedPredictionCard>
        );
      })}
    </ul>
  );
}

/** Before the lock: a reminder that the others' podiums stay hidden until then. */
export function RevealHidden() {
  return (
    <div className="mx-4 flex flex-col items-center gap-1 rounded-card border-2 border-dashed border-game-edge-strong p-5 text-center text-game-ink-soft">
      <Lock className="size-6" />
      <p className="font-bold text-game-ink">{messages.reveal.hiddenTitle}</p>
      <p className="text-sm">{messages.reveal.hiddenText}</p>
    </div>
  );
}
