import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import type { Podium } from "@/domain/podium-draft";
import { duelOf, type Duel } from "@/domain/photo-finish";
import type { JokerValues } from "@/domain/joker-values";
import type { LeaguePlay } from "@/domain/league-jokers";
import { rankPlayers, totalsOf } from "@/domain/ranking";
import type { EventBets, ScoringRules } from "@/domain/scoring";

import {
  eachOfMyLeagues,
  leagueLines,
  type LeaguePorts,
  type MyLeague,
  type RankingLine,
} from "./rankings";
import type { RevealRepository } from "./reveal";

/** What « Il me faut quoi pour gagner ? » shows for one league (#1839). */
export type PhotoFinishView =
  | ({ kind: "pending"; leagueId: string; duel: Duel } & Faces & Picks)
  /** The final is settled: the real points of the evening replace the scenario. */
  | ({
      kind: "settled";
      leagueId: string;
      viewer: { pseudo: string; points: number; gain: number };
      target: { pseudo: string; points: number; gain: number };
      viewerLeads: boolean;
      viewerAhead: boolean;
    } & Faces);

/** The outfits of the two players. */
type Faces = { viewerOutfit: Outfit; targetOutfit: Outfit };
/** Their podiums on the final, as revealed after the lock. */
type Picks = { viewerPodium: Podium | null; targetPodium: Podium | null };

export type PhotoFinishInput = {
  userId: string;
  /** The last final of the evening, once its lock is past. */
  event: {
    id: string;
    competitionSlug: string;
    lockAt: string;
    family?: RankingLine["eventFamily"];
    startsAt: string;
    settled: boolean;
  };
  /** The finals of the same competition day, the last one included. */
  eveningEventIds: string[];
  leagues: MyLeague[];
  rules: ScoringRules;
  /** The joker values of the event's competition (#1311). */
  jokerValues: JokerValues;
  bets: EventBets;
  french: ReadonlySet<string>;
  now: Date;
};

/**
 * The duel of the player and the one just ahead of them, in each league that counts the final
 * (#1839). Computed here, on the server, and only once the final is locked: before the lock the
 * reveal gives nothing of the others' podiums, so no league gets anything. A league the player is
 * not a member of is never read: the members and the lines come from the leagues of the player.
 */
export function getPhotoFinish(ports: LeaguePorts & { reveal: RevealRepository }) {
  return {
    async execute(input: PhotoFinishInput): Promise<PhotoFinishView[]> {
      const { event } = input;
      if (input.now.getTime() < Date.parse(event.lockAt)) return [];
      const { locked, predictions } = await ports.reveal.listForEvent(event.id);
      if (!locked) return [];
      const podiumOf = new Map(predictions.map((p) => [p.userId, p.podium]));
      const crowd = predictions.map((p) => p.podium);
      const evening = new Set(input.eveningEventIds);
      const found = await eachOfMyLeagues(ports, input.leagues, (lines, league) => {
        // Who counts on the final in this league: the members whose podium it adds up (families,
        // entry of the competition, absences and the podiums they added, all as in the ranking).
        const synthetic = predictions.map((p): RankingLine => ({
          userId: p.userId,
          pseudo: p.pseudo,
          outfit: p.outfit,
          points: 0,
          reasons: [],
          eventId: event.id,
          eventStartsAt: event.startsAt,
          eventLockAt: event.lockAt,
          competitionSlug: event.competitionSlug,
          eventFamily: event.family,
        }));
        const counted = new Set(leagueLines(synthetic, league).map((l) => l.userId));
        if (!counted.has(input.userId)) return null;

        const ofEvening = lines.filter(
          (l) =>
            l.eventId === "" ||
            (evening.has(l.eventId) && (event.settled || l.eventId !== event.id)),
        );
        const rows = rankPlayers(
          totalsOf(ofEvening, (id) => ofEvening.find((l) => l.userId === id)?.pseudo ?? ""),
        );
        const at = rows.findIndex((r) => r.userId === input.userId);
        const me = rows[at];
        const viewerLeads = at === 0;
        const other = viewerLeads ? rows[1] : rows[at - 1];
        if (!me || !other) return null;

        const outfitFor = (id: string) =>
          lines.find((l) => l.userId === id)?.outfit ?? DEFAULT_OUTFIT;
        const faces = { viewerOutfit: outfitFor(me.userId), targetOutfit: outfitFor(other.userId) };
        const gainOf = (id: string) =>
          lines
            .filter((l) => l.userId === id && l.eventId === event.id)
            .reduce((sum, l) => sum + l.points, 0);
        if (event.settled) {
          return {
            kind: "settled",
            leagueId: league.id,
            ...faces,
            viewer: { pseudo: me.pseudo, points: me.points, gain: gainOf(me.userId) },
            target: { pseudo: other.pseudo, points: other.points, gain: gainOf(other.userId) },
            viewerLeads,
            viewerAhead: me.points > other.points,
          } satisfies PhotoFinishView;
        }

        const played = league.plays.filter((p: LeaguePlay) => p.eventId === event.id);
        const sideOf = (row: typeof me) => ({
          userId: row.userId,
          pseudo: row.pseudo,
          before: row.points,
          prediction: counted.has(row.userId) ? (podiumOf.get(row.userId) ?? null) : null,
          joker: played.find((p) => p.userId === row.userId && !p.failed)?.joker ?? null,
        });
        return {
          kind: "pending",
          leagueId: league.id,
          ...faces,
          viewerPodium: podiumOf.get(me.userId) ?? null,
          targetPodium: counted.has(other.userId) ? (podiumOf.get(other.userId) ?? null) : null,
          duel: duelOf({
            viewer: sideOf(me),
            target: sideOf(other),
            viewerLeads,
            plays: played,
            predictions: crowd,
            rules: input.rules,
            jokerValues: input.jokerValues,
            bets: input.bets,
            french: input.french,
          }),
        } satisfies PhotoFinishView;
      });
      return input.leagues.flatMap((l) => (found[l.id] ? [found[l.id]!] : []));
    },
  };
}
