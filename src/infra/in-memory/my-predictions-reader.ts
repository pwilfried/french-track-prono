import {
  PLACED_SINCE_DAYS,
  type MyFinal,
  type MyPredictionsReader,
  type PlacedRow,
  type ScoredRow,
} from "@/application/my-predictions";
import type { EventStatus } from "@/domain/event";
import type { LineJoker } from "@/domain/league-jokers";
import type { Podium } from "@/domain/podium-draft";
import type { PodiumGap } from "@/domain/podium-gap";
import { canPredictRound } from "@/domain/rounds";
import type { ScoreReason } from "@/domain/scoring";

/** An event of the fake: a final unless told otherwise, its start list with the official ranks. */
export type FakeMyEvent = MyFinal & {
  final?: boolean;
  /** The rounds to run before it. */
  previousRounds?: { status: EventStatus }[];
  athletes: { athleteId: string; name: string; rank?: number }[];
  /** The ids of those who left the final once picked (#3050). */
  left?: string[];
};

export type FakeMyPredictionsData = {
  events: FakeMyEvent[];
  predictions: { userId: string; eventId: string; podium: Podium }[];
  scores: {
    userId: string;
    eventId: string;
    points: number;
    reasons: ScoreReason[];
    jokerPoints?: Partial<Record<LineJoker, number>>;
  }[];
  jokers: { userId: string; eventId: string; kind: string }[];
  /** The competitions of each league a player is in; a player in no league has none. */
  leagues?: { userId: string; name?: string; competitionSlugs: string[] }[];
};

/**
 * Test double of the MyPredictionsReader port (#1347), with the rule of the database: a session
 * reads its own podiums, another player's only once locked. One store, one reader per session.
 */
export function createInMemoryMyPredictionsStore(
  data: FakeMyPredictionsData,
  now: () => Date = () => new Date(),
) {
  const open = (e: MyFinal) => Date.parse(e.lockAt) > now().getTime();
  const finalOf = (e: FakeMyEvent): MyFinal => ({
    eventId: e.eventId,
    eventSlug: e.eventSlug,
    competitionSlug: e.competitionSlug,
    competitionName: e.competitionName,
    discipline: e.discipline,
    gender: e.gender,
    family: e.family,
    startsAt: e.startsAt,
    lockAt: e.lockAt,
    cancellation: e.cancellation ?? null,
  });

  return {
    reader(sessionUserId: string): MyPredictionsReader {
      const visible = (userId: string, event: FakeMyEvent) =>
        userId === sessionUserId || !open(event);
      const podiumOf = (userId: string, event: FakeMyEvent) =>
        visible(userId, event)
          ? data.predictions.find((p) => p.userId === userId && p.eventId === event.eventId)
          : undefined;
      const gapsOf = (userId: string, event: FakeMyEvent): PodiumGap[] => {
        const podium = podiumOf(userId, event)?.podium;
        if (!podium || !open(event) || userId !== sessionUserId) return [];
        return event.athletes
          .filter((a) => event.left?.includes(a.athleteId))
          .filter((a) => Object.values(podium).includes(a.athleteId))
          .map(({ athleteId, name }) => ({
            eventId: event.eventId,
            athleteId,
            name,
            reason: "withdrawn",
          }));
      };
      const scoreOf = (userId: string, eventId: string) =>
        data.scores.find((s) => s.userId === userId && s.eventId === eventId);
      const row = (userId: string, event: FakeMyEvent, podium: Podium): PlacedRow => ({
        final: finalOf(event),
        podium,
        athletes: event.athletes.map((a) => ({ ...a, rank: a.rank ?? null })),
        jokers: data.jokers
          .filter((j) => j.userId === userId && j.eventId === event.eventId)
          .filter(() => userId === sessionUserId || !open(event))
          .map((j) => j.kind),
      });

      return {
        async toDo(userId) {
          return data.events
            .filter((e) => (e.final ?? true) && open(e) && !e.cancellation)
            .filter((e) => !podiumOf(userId, e) || gapsOf(userId, e).length > 0)
            .sort((a, b) => Date.parse(a.lockAt) - Date.parse(b.lockAt))
            .map((e) => ({
              e,
              awaitsRounds: !canPredictRound("final", e.previousRounds ?? []),
            }))
            .filter(({ e, awaitsRounds }) => awaitsRounds || e.athletes.length > 0)
            .map(({ e, awaitsRounds }) => {
              const gaps = gapsOf(userId, e);
              return { ...finalOf(e), awaitsRounds, ...(gaps.length > 0 ? { gaps } : {}) };
            });
        },
        async myLeagues(userId) {
          // Only the session's own leagues, as row level security does.
          if (userId !== sessionUserId) return [];
          return (data.leagues ?? [])
            .filter((l) => l.userId === userId)
            .map((l, i) => ({
              name: l.name ?? `League ${i + 1}`,
              competitionSlugs: l.competitionSlugs,
            }));
        },
        async placed(userId) {
          return data.events
            .filter((e) => !scoreOf(userId, e.eventId) && !e.cancellation)
            .filter(
              (e) => Date.parse(e.startsAt) >= now().getTime() - PLACED_SINCE_DAYS * 86_400_000,
            )
            .flatMap((e) => {
              const p = podiumOf(userId, e);
              return p && gapsOf(userId, e).length === 0 ? [row(userId, e, p.podium)] : [];
            })
            .sort((a, b) => Date.parse(a.final.startsAt) - Date.parse(b.final.startsAt));
        },
        async scored(userId, page) {
          return data.events
            .filter(
              (e) => page.competitionSlug === null || e.competitionSlug === page.competitionSlug,
            )
            .flatMap((e): ScoredRow[] => {
              const p = podiumOf(userId, e);
              const score =
                scoreOf(userId, e.eventId) ?? (e.cancellation ? { points: 0, reasons: [] } : null);
              if (!p || !score) return [];
              return [
                {
                  ...row(userId, e, p.podium),
                  points: score.points,
                  reasons: score.reasons,
                  jokerPoints: ("jokerPoints" in score && score.jokerPoints) || {},
                },
              ];
            })
            .sort(
              (a, b) =>
                Date.parse(b.final.startsAt) - Date.parse(a.final.startsAt) ||
                a.final.eventSlug.localeCompare(b.final.eventSlug),
            )
            .slice(page.offset, page.offset + page.limit);
        },
      };
    },
  };
}
