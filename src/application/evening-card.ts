import type { Bib } from "@/domain/bib";
import { mainLeague } from "@/domain/home";
import {
  eveningCardDay,
  eveningCardOf,
  type EveningCard,
  type EveningFinal,
} from "@/domain/evening-card";
import type { EventSummary } from "@/domain/event";
import type { LeaguePlay } from "@/domain/league-jokers";
import { eveningRecap, linesOfDay } from "@/domain/ranking";

import { UseCaseError } from "./errors";
import type { EventReader } from "./list-events";
import {
  leagueScoreLines,
  linesOf,
  type LeaguePorts,
  type MyLeague,
  type RankingLine,
} from "./rankings";

/** The league the card shows the evening in, with the player's lines of that evening. */
type Shown = {
  id: string;
  name: string;
  recap: NonNullable<ReturnType<typeof eveningRecap>>;
  mine: RankingLine[];
  plays: LeaguePlay[];
};

/** The player just ahead in the league, with the points between; null when first. */
function aheadOf(recap: Shown["recap"]): { pseudo: string; gap: number } | null {
  const next = recap.above.at(-1);
  return next && recap.gap !== null ? { pseudo: next.pseudo, gap: recap.gap } : null;
}

/**
 * « Ma soirée » (#1353): the story card of the player's last evening, tonight or last night. The
 * points are those of the league where the player ranks best among those counting the evening
 * (its jokers counted), with the place won or lost over it; without such a league, the player's
 * own points and no place. Null after an evening without any prediction: nothing is offered. Only
 * the player's own lines reach the card.
 */
export function getMyEveningCard(ports: LeaguePorts & { events: EventReader }) {
  return {
    async execute(input: {
      userId: string;
      pseudo: string;
      bib: Bib;
      /** The competition day, YYYY-MM-DD. */
      today: string;
      competitions: { slug: string; name: string }[];
      leagues: (MyLeague & { name: string })[];
    }): Promise<EveningCard | null> {
      const slugs = input.competitions.map((c) => c.slug);
      const own = (await linesOf(ports.ranking, slugs, [input.userId])).filter(
        (l) => l.userId === input.userId && l.eventId !== "",
      );
      const day = eveningCardDay(own, input.today);
      if (!day) return null;

      const shown: Shown[] = [];
      await Promise.all(
        input.leagues.map(async (league) => {
          try {
            const { lines, plays } = await leagueScoreLines(ports, {
              ...league,
              leagueId: league.id,
            });
            const pseudoOf = (id: string) => lines.find((l) => l.userId === id)?.pseudo ?? "";
            const recap = eveningRecap(lines, pseudoOf, input.userId, day);
            const mine = linesOfDay(
              lines.filter((l) => l.userId === input.userId && l.eventId !== ""),
              day,
            );
            if (recap && mine.length > 0) shown.push({ ...league, recap, mine, plays });
          } catch (error) {
            if (!(error instanceof UseCaseError)) throw error;
          }
        }),
      );
      // In the order of the player's leagues, so a tie always picks the same one.
      shown.sort(
        (a, b) =>
          input.leagues.findIndex((l) => l.id === a.id) -
          input.leagues.findIndex((l) => l.id === b.id),
      );
      const league = shown.find((l) => l.id === mainLeague(shown)) ?? null;
      const lines = league?.mine ?? linesOfDay(own, day);

      const eventsOf = new Map<string, EventSummary>();
      const daySlugs = [...new Set(lines.map((l) => l.competitionSlug ?? ""))];
      for (const events of await Promise.all(
        daySlugs.map((slug) => ports.events.listByCompetition(slug)),
      )) {
        for (const e of events) eventsOf.set(e.id, e);
      }
      const jokerOf = new Map(
        (league?.plays ?? [])
          .filter((p) => p.userId === input.userId && !p.failed)
          .map((p) => [p.eventId, p.joker]),
      );
      // In the order the finals were run.
      const run = lines
        .filter((l) => eventsOf.has(l.eventId))
        .sort(
          (a, b) =>
            Date.parse(eventsOf.get(a.eventId)!.startsAt) -
            Date.parse(eventsOf.get(b.eventId)!.startsAt),
        );
      const finals: EveningFinal[] = run.flatMap((l) => {
        const e = eventsOf.get(l.eventId);
        return e
          ? [
              {
                eventId: l.eventId,
                discipline: e.discipline,
                gender: e.gender,
                points: l.points,
                joker: jokerOf.get(l.eventId) ?? null,
                perfect: l.reasons.some((r) => r.kind === "perfect_podium"),
              },
            ]
          : [];
      });

      return eveningCardOf({
        day,
        competition:
          input.competitions.find((c) => c.slug === lines[0]?.competitionSlug)?.name ?? null,
        pseudo: input.pseudo,
        bib: input.bib,
        finals,
        place: league
          ? {
              league: league.name,
              rank: league.recap.rank,
              rankBefore: league.recap.day === day ? league.recap.rankBefore : null,
              ahead: aheadOf(league.recap),
            }
          : null,
      });
    },
  };
}
