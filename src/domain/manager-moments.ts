import type { Badge, BadgeLevel } from "./badges";
import type { Outfit } from "./outfit";
import { unpublished, type FeedMoment } from "./league-moments";

/**
 * The moments that do not come from score lines (#875): an athlete won at the reveal of a
 * mercato round, the result of a Manager duel, a personal best broken with « Record perso »
 * (#1250), a badge level won. Each fact gets a stable key: the
 * same fact told twice is one moment.
 */

/** An athlete won at the close of a mercato round. */
export type MercatoWinFact = {
  round: number;
  athleteId: string;
  athlete: string;
  price: number;
  userId: string;
  pseudo: string;
  outfit?: Outfit;
  /** ISO 8601: when the round closed, that is when it was revealed. */
  closedAt: string;
};

/** `pseudo`: null once the player left the league (#2954). */
export type DuelSide = { userId: string; pseudo: string | null; outfit?: Outfit; score: number };

/** A head-to-head whose matchday has its Manager scores. */
export type DuelFact = {
  round: number;
  home: DuelSide;
  away: DuelSide;
  competitionName?: string;
  /** ISO 8601: when the scores of the matchday were computed. */
  scoredAt: string;
};

/** A starter of « Record perso » who beat their record: the card doubled their points (#1250). */
export type RecordFact = {
  round: number;
  athleteId: string;
  athlete: string;
  userId: string;
  pseudo: string;
  outfit?: Outfit;
  competitionName?: string;
  /** ISO 8601: when the scores of the matchday were computed. */
  scoredAt: string;
};

/** A « Transfert express » signed (#1249): the athlete signed, the one let go. */
export type TransferFact = {
  userId: string;
  pseudo: string;
  outfit?: Outfit;
  athlete: string | null;
  released: string | null;
  /** ISO 8601: when the transfer was signed. */
  signedAt: string;
};

/** What a Manager league tells: the facts of its mercato and duels, and the moments published. */
export type ManagerFacts = {
  wins: MercatoWinFact[];
  duels: DuelFact[];
  published: FeedMoment[];
  records?: RecordFact[];
  transfers?: TransferFact[];
};

/** A badge level just won, to publish in the feed of each league of the player. */
export type BadgeMoment = {
  key: string;
  kind: "badge";
  userId: string;
  badge: Badge;
  level: BadgeLevel;
};

/** Keeps the first moment of each key. */
const oncePerKey = <T extends { key: string }>(moments: T[]): T[] => unpublished([], moments);

const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key);

/**
 * « Mercato »: who won which athletes at the reveal of a round, and for how much in all: one
 * moment per round and player (#979), each athlete once per round. The athletes are listed most
 * expensive first.
 */
export function mercatoMoments(wins: MercatoWinFact[]): FeedMoment[] {
  // Sorted first, so the same facts in any order keep the same athlete when one is told twice.
  const athletes = oncePerKey(
    wins
      .map((w) => ({ ...w, key: `${w.round}:${w.athleteId}` }))
      .sort((a, b) => byKey(a, b) || a.userId.localeCompare(b.userId)),
  );
  const moments = new Map<string, FeedMoment & { athletes: { name: string; price: number }[] }>();
  for (const w of athletes) {
    const key = `mercato_win:${w.round}:${w.userId}`;
    const moment = moments.get(key) ?? {
      key,
      kind: "mercato_win",
      happenedAt: w.closedAt,
      pseudo: w.pseudo,
      ...(w.outfit ? { outfit: w.outfit } : {}),
      round: w.round,
      price: 0,
      athletes: [],
    };
    moment.price = (moment.price ?? 0) + w.price;
    moment.athletes.push({ name: w.athlete, price: w.price });
    moments.set(key, moment);
  }
  return [...moments.values()]
    .map((m) => ({
      ...m,
      athletes: m.athletes.sort((a, b) => b.price - a.price || a.name.localeCompare(b.name)),
    }))
    .sort(byKey);
}

/**
 * « Duel »: the result of a head-to-head, winner first (a draw from the home side), once per
 * matchday and fixture. Scores computed again tell the latest ones.
 */
export function duelMoments(duels: DuelFact[]): FeedMoment[] {
  return oncePerKey(
    duels.map((d): FeedMoment => {
      const [first, second] = d.away.score > d.home.score ? [d.away, d.home] : [d.home, d.away];
      return {
        key: `duel_result:${d.round}:${d.home.userId}`,
        kind: "duel_result",
        happenedAt: d.scoredAt,
        pseudo: first.pseudo,
        ...(first.outfit ? { outfit: first.outfit } : {}),
        otherPseudo: second.pseudo,
        ...(d.competitionName ? { competitionName: d.competitionName } : {}),
        scores: [first.score, second.score],
      };
    }),
  ).sort(byKey);
}

/**
 * « Record perso »: the starter who beat their record, and whose points the card doubled; once per
 * matchday and player (the card is played once in the season). Scores computed again keep the
 * first time it was told.
 */
export function recordMoments(records: RecordFact[]): FeedMoment[] {
  return oncePerKey(
    [...records]
      .sort((a, b) => a.scoredAt.localeCompare(b.scoredAt))
      .map((r): FeedMoment => ({
        key: `personal_best:${r.round}:${r.userId}`,
        kind: "personal_best",
        happenedAt: r.scoredAt,
        pseudo: r.pseudo,
        ...(r.outfit ? { outfit: r.outfit } : {}),
        athlete: r.athlete,
        ...(r.competitionName ? { competitionName: r.competitionName } : {}),
      })),
  ).sort(byKey);
}

/** « Transfert express » (#1249): once per player and league, the card being played once. */
export function transferMoments(transfers: TransferFact[]): FeedMoment[] {
  return transfers
    .map((t): FeedMoment => ({
      key: `express_transfer:${t.userId}`,
      kind: "express_transfer",
      happenedAt: t.signedAt,
      pseudo: t.pseudo,
      ...(t.outfit ? { outfit: t.outfit } : {}),
      ...(t.athlete ? { athlete: t.athlete } : {}),
      ...(t.released ? { released: t.released } : {}),
    }))
    .sort(byKey);
}

/** The feed of a Manager league: its mercato, its duels and the moments published, latest first. */
export function managerMoments(facts: ManagerFacts): FeedMoment[] {
  return oncePerKey([
    ...mercatoMoments(facts.wins),
    ...duelMoments(facts.duels),
    ...recordMoments(facts.records ?? []),
    ...transferMoments(facts.transfers ?? []),
    ...facts.published,
  ]).sort((a, b) => b.happenedAt.localeCompare(a.happenedAt) || byKey(a, b));
}

/** « Badge »: each level a player has just won, once per player, badge and level. */
export function badgeMoments(
  userId: string,
  raised: { badge: Badge; level: BadgeLevel }[],
): BadgeMoment[] {
  return oncePerKey(
    raised.map((r): BadgeMoment => ({
      key: `badge:${userId}:${r.badge}:${r.level}`,
      kind: "badge",
      userId,
      badge: r.badge,
      level: r.level,
    })),
  ).sort(byKey);
}
