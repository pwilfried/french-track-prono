// What a full evening (rehearsal/evening.ts, #2369) must have kept and counted, worked out apart
// from the app: on top of rehearsal/points.ts, and like it, never from src/.
import { PUBLISHED, scoreFinal, type Final, type Joker, type Score } from "./points";

/** A joker as it was accepted: on which final, for whom; `jokerFor` as in points.ts. */
export type Card = { final: string; player: string; joker: Joker; jokerFor?: string };

export type PlayedLeague = {
  members: string[];
  /** By final: who added their prediction to this league. */
  counted: Record<string, ReadonlySet<string>>;
  cards: Card[];
};

/** `lock`: its hour; finals locked at the same moment have the same one. */
export type LockedFinal = Final & { lock: number };

type Standing = { points: number; perfect: number; winners: number };

/** Did the prediction find the winner? Read in the first line of the detail. */
const foundWinner = (score: Score) =>
  score.detail[0]!.split(" : ")[1]!.startsWith(String(PUBLISHED.rightPlace));

const ranked = (standings: Map<string, Standing>) =>
  [...standings]
    .sort(
      ([a, x], [b, y]) =>
        y.points - x.points ||
        y.perfect - x.perfect ||
        y.winners - x.winners ||
        a.localeCompare(b, "fr"),
    )
    .map(([member]) => member);

/**
 * The points of each member in the league, the finals given in the order of their locks. The
 * Miroir copies the member who led on the finals locked before (points, perfect podiums, winners
 * found, then pseudo), after that member's own card and the Sabotages.
 */
export function leagueTotals(finals: LockedFinal[], league: PlayedLeague): Record<string, number> {
  const standings = new Map<string, Standing>(
    league.members.map((m) => [m, { points: 0, perfect: 0, winners: 0 }]),
  );
  /** The members in the order of the league, before the finals of the lock being read. */
  let order: string[] = [];
  let lock: number | null = null;
  for (const final of finals) {
    if (final.lock !== lock) {
      lock = final.lock;
      order = ranked(standings);
    }
    const cards = new Map(
      league.cards.filter((c) => c.final === final.name).map((c) => [c.player, c]),
    );
    const scores = scoreFinal({
      ...final,
      predictions: Object.fromEntries(
        Object.entries(final.predictions).map(([player, p]) => {
          const card = cards.get(player);
          // The Miroirs are read below: the leader may hold one too.
          return [
            player,
            !card || card.joker === "miroir"
              ? p
              : { ...p, joker: card.joker, jokerFor: card.jokerFor },
          ];
        }),
      ),
    });
    const counts = (player: string) =>
      league.counted[final.name]?.has(player) === true && player in final.predictions;
    const gained = league.members.filter(counts).map((player) => {
      const score = scores[player]!;
      if (cards.get(player)?.joker !== "miroir") return { player, score, points: score.league };
      const leader = order.find((member) => member !== player);
      const copied = leader !== undefined && counts(leader) ? scores[leader]!.league : 0;
      return { player, score, points: copied + PUBLISHED.mirror, mirror: true };
    });
    for (const { player, score, points, mirror } of gained) {
      const standing = standings.get(player)!;
      standing.points += points;
      // A Miroir leaves the player's own podium out.
      if (mirror) continue;
      if (score.detail.some((line) => line.startsWith("podium parfait"))) standing.perfect++;
      if (foundWinner(score)) standing.winners++;
    }
  }
  return Object.fromEntries([...standings].map(([player, { points }]) => [player, points]));
}

/** `at`: the hour as the database writes it, to the microsecond. */
export type Bid = { player: string; athlete: string; amount: number; at: string };

/** Who wins each athlete of a closed round: the highest bid, then the earliest. */
export function roundWinners(bids: Bid[]): Record<string, { player: string; amount: number }> {
  const best: Record<string, Bid> = {};
  for (const bid of bids) {
    const held = best[bid.athlete];
    if (!held || bid.amount > held.amount || (bid.amount === held.amount && bid.at < held.at)) {
      best[bid.athlete] = bid;
    }
  }
  return Object.fromEntries(
    Object.entries(best).map(([athlete, { player, amount }]) => [athlete, { player, amount }]),
  );
}

/** The clubs on the average of their players with points, to one decimal, from `minimum` players. */
export function clubRanking(
  points: Record<string, number>,
  clubOf: Record<string, string>,
  minimum: number,
): Record<string, { players: number; average: number; rank: number }> {
  const clubs = new Map<string, number[]>();
  for (const [player, total] of Object.entries(points)) {
    const club = clubOf[player];
    if (club) clubs.set(club, [...(clubs.get(club) ?? []), total]);
  }
  const ranked = [...clubs]
    .filter(([, totals]) => totals.length >= minimum)
    .map(([club, totals]) => ({
      club,
      players: totals.length,
      average: Math.round((totals.reduce((a, b) => a + b, 0) * 10) / totals.length) / 10,
    }));
  return Object.fromEntries(
    ranked.map(({ club, players, average }) => [
      club,
      { players, average, rank: 1 + ranked.filter((other) => other.average > average).length },
    ]),
  );
}

/**
 * What the database keeps against the last answer « saved » of each key. `unanswered`: what was
 * sent without an answer since (a cut, a timeout), which may or may not have been kept.
 */
export function lostOrChanged(
  accepted: Record<string, string>,
  kept: Record<string, string>,
  unanswered: Record<string, string[]> = {},
): string[] {
  const keys = [...new Set([...Object.keys(accepted), ...Object.keys(kept)])].sort();
  return keys.flatMap((key) => {
    if (kept[key] === accepted[key]) return [];
    if (kept[key] !== undefined && unanswered[key]?.includes(kept[key])) return [];
    if (accepted[key] === undefined) return [`${key}: never accepted`];
    return [`${key}: ${kept[key] === undefined ? "lost" : "changed"}`];
  });
}

/** The value `share` % of the list does not pass; 0 for an empty list. */
export function percentile(list: readonly number[], share: number): number {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((sorted.length * share) / 100) - 1)] ?? 0;
}
