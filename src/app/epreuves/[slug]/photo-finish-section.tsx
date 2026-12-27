import { UseCaseError } from "@/application/errors";
import { listEvents } from "@/application/list-events";
import { listMyLeagues } from "@/application/leagues";
import { getPhotoFinish, type PhotoFinishView } from "@/application/photo-finish";
import { getEventOdds } from "@/application/set-event-odds";
import { LeaguePicker } from "@/components/photo-finish/league-picker";
import { PhotoFinishCard } from "@/components/photo-finish/photo-finish-card";
import { competitionDay } from "@/domain/competition";
import { eventPhase } from "@/domain/countdown";
import type { EventDetail } from "@/domain/event";
import { compareEvents } from "@/domain/event";
import { disciplineRulesOf } from "@/domain/discipline-rules";
import { rulesFromScale } from "@/domain/fun-facts";
import { jokerValuesOf } from "@/domain/joker-values";
import { FRANCE } from "@/domain/league-jokers";
import {
  createPublicSupabaseClient,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseOddsRepository,
  createSupabaseRevealRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { playerRanking } from "../../player-ranking";
import { publicEventReader } from "../../public-data";
import { logReadFailure } from "../../read-or";
import { loadScale } from "../../scale";
import { getSessionClient } from "../../session";

/** The finals of the competition day of the event, in running order; null when it is not a final. */
async function eveningOf(event: EventDetail) {
  if (event.round !== "final" || !event.competitionSlug) return null;
  const finals = await listEvents({ events: publicEventReader() }).execute({
    competitionSlug: event.competitionSlug,
  });
  const day = competitionDay(event.startsAt);
  return finals.filter((f) => competitionDay(f.startsAt) === day).sort(compareEvents);
}

/**
 * « Il me faut quoi pour gagner ? » (#1839): a block at the top of the page of the last final of
 * the evening, only once it is locked, for a player in a league that counts it. Everything is
 * computed here, on the server; before the lock nothing is read at all.
 */
async function load(event: EventDetail, userId: string, requested: string | undefined) {
  if (!event.competitionSlug || eventPhase(new Date(), event.lockAt) === "open") return null;
  const competitionSlug = event.competitionSlug;
  try {
    const evening = await eveningOf(event);
    // Only the last final of the evening, and only when the earlier ones are settled: their
    // points are the ground the scenario stands on.
    if (!evening || evening.at(-1)?.id !== event.id) return null;
    if (evening.some((f) => f.id !== event.id && !f.winner)) return null;

    const client = await getSessionClient();
    const leagueRepository = createSupabaseLeagueRepository(client);
    const mine = (await listMyLeagues({ leagues: leagueRepository }).execute()).filter(
      (league) => !league.closedAt && league.competitionSlugs.includes(competitionSlug),
    );
    if (mine.length === 0) return null;

    const odds = event.oddsRequired
      ? (
          await getEventOdds({
            odds: createSupabaseOddsRepository(createPublicSupabaseClient()),
          }).execute({
            eventId: event.id,
          })
        ).odds
      : null;
    const scale = await loadScale(competitionSlug);
    const views = await getPhotoFinish({
      ranking: playerRanking(client),
      leagues: leagueRepository,
      jokers: createSupabaseLeagueJokerRepository(client),
      reveal: createSupabaseRevealRepository(client),
    }).execute({
      userId,
      event: {
        id: event.id,
        competitionSlug,
        lockAt: event.lockAt,
        startsAt: event.startsAt,
        family: event.markFamily,
        settled: event.results.length > 0,
      },
      eveningEventIds: evening.map((f) => f.id),
      leagues: mine,
      rules: rulesFromScale(scale),
      jokerValues: jokerValuesOf(scale),
      bets: { odds, tolerance: disciplineRulesOf(scale, event.discipline)?.tolerance ?? null },
      french: new Set(
        event.entries.filter((e) => e.countryCode === FRANCE).map((e) => e.athleteId),
      ),
      now: new Date(),
    });
    if (views.length === 0) return null;

    // The league shown: the one asked, else the closest gap (the tightest race first).
    const byGap = (view: PhotoFinishView) =>
      view.kind === "pending" ? view.duel.gap : gapOf(view);
    const shown =
      views.find((v) => v.leagueId === requested) ??
      [...views].sort((a, b) => byGap(a) - byGap(b))[0]!;
    const names = Object.fromEntries(event.entries.map((e) => [e.athleteId, e.name]));
    const leagues = views.map((v) => ({
      id: v.leagueId,
      name: mine.find((l) => l.id === v.leagueId)?.name ?? "",
    }));
    return { shown, names, leagues };
  } catch (error) {
    // The block is a bonus: when it cannot be read, the page stays as it was.
    if (error instanceof UseCaseError) {
      logReadFailure("photo-finish", error);
      return null;
    }
    throw error;
  }
}

const gapOf = (view: Extract<PhotoFinishView, { kind: "settled" }>) =>
  Math.abs(view.viewer.points - view.target.points);

export async function PhotoFinishSection({
  event,
  userId,
  requested,
}: {
  event: EventDetail;
  userId: string;
  /** The league asked in the URL (`?duel=`). */
  requested: string | undefined;
}) {
  const found = await load(event, userId, requested);
  if (!found) return null;
  const { shown, names, leagues } = found;
  return (
    <section
      aria-labelledby="photo-finish-title"
      className="game-night-tokens flex flex-col gap-4 bg-game-night py-5 text-white"
    >
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <div className="flex flex-col gap-3 px-4">
          <h2
            id="photo-finish-title"
            className="font-game text-4xl leading-none font-black uppercase"
          >
            {messages.photoFinish.title}
          </h2>
          {leagues.length > 1 && <LeaguePicker leagues={leagues} value={shown.leagueId} />}
        </div>
        <PhotoFinishCard view={shown} names={names} rankingHref={`/ligues/${shown.leagueId}`} />
      </div>
    </section>
  );
}
