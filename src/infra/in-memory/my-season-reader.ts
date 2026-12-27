import type { MySeasonData, MySeasonReader } from "@/application/my-season-data";
import type { DisciplineFamily } from "@/domain/discipline";
import type { EventGender } from "@/domain/event";
import type { Round } from "@/domain/rounds";
import { rankPlayers, totalsOf } from "@/domain/ranking";
import type { ScoreReason } from "@/domain/scoring";

/** The season as the fake keeps it: events, everyone's score lines, everyone's predictions. */
export type InMemorySeasonWorld = {
  events: {
    id: string;
    competitionSlug: string;
    startsAt: string;
    discipline: string;
    gender: EventGender;
    round: Round;
    family: DisciplineFamily | null;
    /** The final did not take place (#2302). */
    cancelled?: boolean;
  }[];
  lines: { userId: string; eventId: string; points: number; reasons: ScoreReason[] }[];
  /** `firstCountry`: country of the athlete picked first, null for « Autre athlète ». */
  predictions: { userId: string; eventId: string; firstCountry: string | null }[];
  /** Blocked players: out of the others' rankings, as the row security of score_events. */
  blocked?: string[];
};

const byStart = <T extends { startsAt: string; eventId: string }>(a: T, b: T) =>
  Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.eventId.localeCompare(b.eventId);

/**
 * Test double of the MySeasonReader port. As the Supabase function reads the session, the reader
 * of `session(me)` answers `me`'s season whatever the id it is given.
 */
export function createInMemoryMySeasonReader(world: InMemorySeasonWorld) {
  return {
    session(me: string): MySeasonReader {
      return {
        async read(_userId, slugs): Promise<MySeasonData> {
          const events = new Map(
            world.events.filter((e) => slugs.includes(e.competitionSlug)).map((e) => [e.id, e]),
          );
          const blocked = new Set(world.blocked ?? []);
          const lines = world.lines.filter(
            (l) => events.has(l.eventId) && (l.userId === me || !blocked.has(l.userId)),
          );
          const ranked = rankPlayers(totalsOf(lines, (id) => id));
          const mine = lines.filter((l) => l.userId === me);
          const sums = new Map<string, number>();
          for (const l of lines) sums.set(l.eventId, (sums.get(l.eventId) ?? 0) + l.points);
          const predictions = world.predictions.filter(
            (p) => p.userId === me && events.has(p.eventId),
          );
          const won = (eventId: string) =>
            mine.some(
              (l) =>
                l.eventId === eventId && l.reasons.some((r) => r.kind === "exact" && r.slot === 1),
            );
          const myTotals = ranked.find((p) => p.userId === me);
          return {
            rank: myTotals?.rank ?? null,
            players: ranked.length,
            points: myTotals?.points ?? 0,
            lines: mine.map((l) => {
              const e = events.get(l.eventId)!;
              return {
                eventId: l.eventId,
                eventStartsAt: e.startsAt,
                points: l.points,
                reasons: l.reasons,
                discipline: e.discipline,
                gender: e.gender,
                family: e.family,
              };
            }),
            computedEvents: [...sums]
              .map(([eventId, points]) => ({
                eventId,
                startsAt: events.get(eventId)!.startsAt,
                points,
              }))
              .sort(byStart),
            finals: [...events.values()]
              .filter((e) => e.round === "final" && !e.cancelled)
              .map((e) => ({
                eventId: e.id,
                startsAt: e.startsAt,
                competitionSlug: e.competitionSlug,
              }))
              .sort(byStart),
            predictedEventIds: predictions.map((p) => p.eventId).sort(),
            frenchWinnerEventIds: predictions
              .filter((p) => p.firstCountry === "FRA" && won(p.eventId))
              .map((p) => p.eventId)
              .sort(),
          };
        },
      };
    },
  };
}
