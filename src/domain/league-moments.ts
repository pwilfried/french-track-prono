import type { Animal } from "./band";
import type { Badge, BadgeLevel } from "./badges";
import type { JokerEffect, PredictionJoker } from "./league-jokers";
import type { Outfit } from "./outfit";
import { competitionDay } from "./competition";
import { rankPlayers, totalsOf } from "./ranking";
import type { ScoreReason } from "./scoring";

/** What the app tells in the feed of a league (#671). The texts live in the messages file. */
export const MOMENT_KINDS = [
  "perfect_podium",
  "new_leader",
  "duel_result",
  "mercato_win",
  "badge",
  "streak",
  "trophy",
  /** A member left the league or was removed (#1202): their points stay. */
  "member_left",
  /** A starter beat their record with « Record perso » (#1250), in a Manager league. */
  "personal_best",
  /** A player signed a free athlete with « Transfert express » (#1249), in a Manager league. */
  "express_transfer",
  /** A league joker (#1262): who sabotaged whom, a mirror, a sabotage that missed (its author only). */
  "sabotage",
  "mirror",
  "sabotage_missed",
  /** The creator changed the jokers of the league before its first lock (#2043). */
  "jokers_changed",
] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

export const isMomentKind = (kind: string): kind is MomentKind =>
  (MOMENT_KINDS as readonly string[]).includes(kind);

/** A run of scoring predictions is told when it reaches one of these lengths. */
export const STREAK_STEPS = [5, 7, 10] as const;

/** One score line of a league: a member's points on one event. */
export type MomentLine = {
  userId: string;
  pseudo: string;
  points: number;
  reasons: ScoreReason[];
  eventId: string;
  /** ISO 8601: orders the events. */
  eventStartsAt: string;
};

/**
 * A moment to publish. `key` names the fact: the same fact always gets the same key, so a
 * computation run again publishes nothing new.
 */
export type LeagueMoment = {
  key: string;
  kind: "perfect_podium" | "new_leader" | "streak" | "sabotage" | "mirror" | "sabotage_missed";
  userId: string;
  eventId: string;
  /** Streak: the number of scoring predictions in a row. */
  length?: number;
  /** The member sabotaged, or the leader a mirror copied (#1262). */
  otherUserId?: string;
  /** A sabotage: the target's points before it; `points` after. */
  before?: number;
  /** A mirror: the leader's points copied; `points` the player's. */
  leaderPoints?: number;
  points?: number;
};

const byEvent = (a: MomentLine, b: MomentLine) =>
  a.eventStartsAt.localeCompare(b.eventStartsAt) || a.eventId.localeCompare(b.eventId);

/** The events of the lines, in the order they took place. */
function eventsInOrder(lines: MomentLine[]): string[] {
  const seen = new Set<string>();
  return [...lines]
    .sort(byEvent)
    .flatMap((l) => (seen.has(l.eventId) ? [] : (seen.add(l.eventId), [l.eventId])));
}

/** The one player alone in 1st place with points; null when nobody scored or several share it. */
function leaderOf(lines: MomentLine[]): string | null {
  const pseudoOf = new Map(lines.map((l) => [l.userId, l.pseudo]));
  const ranked = rankPlayers(totalsOf(lines, (id) => pseudoOf.get(id) ?? ""));
  const first = ranked.filter((p) => p.rank === 1);
  return first.length === 1 && first[0].points > 0 ? first[0].userId : null;
}

/** Each member who found the perfect podium of an event. */
function perfectPodiums(lines: MomentLine[]): LeagueMoment[] {
  return lines
    .filter((l) => l.reasons.some((r) => r.kind === "perfect_podium"))
    .map((l) => ({
      key: `perfect_podium:${l.eventId}:${l.userId}`,
      kind: "perfect_podium",
      userId: l.userId,
      eventId: l.eventId,
    }));
}

/** Each time a new player is alone in 1st place once an event is scored. A tie changes nothing. */
function newLeaders(lines: MomentLine[]): LeagueMoment[] {
  const moments: LeagueMoment[] = [];
  const done = new Set<string>();
  let leader: string | null = null;
  for (const eventId of eventsInOrder(lines)) {
    done.add(eventId);
    const now = leaderOf(lines.filter((l) => done.has(l.eventId)));
    if (now && now !== leader) {
      moments.push({
        key: `new_leader:${eventId}:${now}`,
        kind: "new_leader",
        userId: now,
        eventId,
      });
      leader = now;
    }
  }
  return moments;
}

/** Each member whose run of scoring predictions reaches 5, 7 or 10. An event without points ends it. */
function streaks(lines: MomentLine[]): LeagueMoment[] {
  const moments: LeagueMoment[] = [];
  const players = [...new Set(lines.map((l) => l.userId))];
  for (const userId of players) {
    let run = 0;
    for (const line of lines.filter((l) => l.userId === userId).sort(byEvent)) {
      run = line.points > 0 ? run + 1 : 0;
      if ((STREAK_STEPS as readonly number[]).includes(run)) {
        moments.push({
          key: `streak:${userId}:${run}:${line.eventId}`,
          kind: "streak",
          userId,
          eventId: line.eventId,
          length: run,
        });
      }
    }
  }
  return moments;
}

/**
 * The moments of the league jokers (#1262): who sabotaged whom with the target's points before and
 * after, a mirror with the leader copied, a sabotage that missed (told to its author only).
 */
export function jokerMoments(effects: readonly JokerEffect[]): LeagueMoment[] {
  return effects.map(jokerMoment).sort((a, b) => a.key.localeCompare(b.key));
}

/** The moment of one joker effect, named by its kind, event and author. */
function jokerMoment(e: JokerEffect): LeagueMoment {
  const base = {
    key: `${e.kind}:${e.eventId}:${e.userId}`,
    userId: e.userId,
    eventId: e.eventId,
  };
  switch (e.kind) {
    case "sabotage":
      return { ...base, kind: e.kind, otherUserId: e.target, before: e.before, points: e.after };
    case "sabotage_missed":
      return { ...base, kind: e.kind, otherUserId: e.target };
    case "mirror":
      return {
        ...base,
        kind: e.kind,
        otherUserId: e.leader,
        leaderPoints: e.leaderPoints,
        points: e.points,
      };
  }
}

/**
 * The moments told by the score lines of a league (#671): perfect podiums, changes of 1st place,
 * runs of scoring predictions. Pure: the same lines (one per player and event, as stored), in any
 * order, give the same moments.
 */
export function leagueMoments(lines: MomentLine[]): LeagueMoment[] {
  return [...perfectPodiums(lines), ...newLeaders(lines), ...streaks(lines)].sort((a, b) =>
    a.key.localeCompare(b.key),
  );
}

/** The moments not published yet: a fact already told is never told again. */
export function unpublished<T extends { key: string }>(
  published: Iterable<string>,
  moments: T[],
): T[] {
  const known = new Set(published);
  return moments.filter((m) => (known.has(m.key) ? false : (known.add(m.key), true)));
}

/** A moment as the feed shows it: the facts, never a text. */
export type FeedMoment = {
  key: string;
  kind: MomentKind;
  /** ISO 8601: when the app published it. */
  happenedAt: string;
  /** Null: a player who left the Manager league since (#2954). */
  pseudo: string | null;
  /** The feed shows the players' pseudo and outfit, nothing else (decision of 14 Nov 2026). */
  outfit?: Outfit;
  /** The other player of a Manager duel. */
  /** Null: they left the Manager league since (#2954). */
  otherPseudo?: string | null;
  competitionName?: string;
  /** The event of the moment; the screen names it. */
  event?: { discipline: string; gender: "F" | "M" | "X" };
  /** Streak length; the credits spent on the athletes of a mercato round. */
  length?: number;
  price?: number;
  /** The mercato round, and the athletes won in it with their price, most expensive first. */
  round?: number;
  athletes?: { name: string; price: number }[];
  /** The starter of « Record perso » who beat their record (#1250); the athlete signed (#1249). */
  athlete?: string;
  /** The athlete let go by « Transfert express » (#1249). */
  released?: string;
  badge?: Badge;
  level?: BadgeLevel;
  /** A duel's scores, winner first. */
  scores?: [number, number];
  /** A trophy won (#1134): a final podium (the whole of it, gold first) or a feat. */
  trophy?: FeedTrophy;
  /** A departure (#1202) by the creator's (or the admin's) removal, not of their own accord. */
  removed?: boolean;
  /**
   * A sabotage (#1262): the target's points before it, `points` after; a mirror: the leader's
   * points copied, `points` the player's.
   */
  before?: number;
  leaderPoints?: number;
  points?: number;
  /** The jokers the creator added and took out (#2043). */
  jokers?: { added: PredictionJoker[]; removed: PredictionJoker[] };
};

/** The trophy of a moment: `pseudo` (the moment's player) holds the feat or the gold. */
export type FeedTrophy = {
  kind: "league" | "manager" | "chrono" | "record";
  animal?: Animal;
  /** The best evening of a Chrono figé, the total of a Record de ligue. */
  points?: number;
  podium?: { pseudo: string; metal: "gold" | "silver" | "bronze" }[];
  /** The podium was made again (#1316): « Podium mis à jour », naming nobody. */
  updated?: true;
};

/** How the feed titles a group of moments: tonight with its competition, yesterday, or a day. */
export type FeedGroupTitle =
  | { kind: "tonight"; competitionName: string | null }
  | { kind: "yesterday" }
  | { kind: "day"; day: string };

export type FeedGroup = { id: string; title: FeedGroupTitle; moments: FeedMoment[] };

/**
 * The feed, latest first, grouped by competition day (Paris time): « Ce soir · <compétition> »,
 * « Hier », then one group per older day.
 */
export function feedGroups(moments: FeedMoment[], now: string): FeedGroup[] {
  const today = competitionDay(now);
  const yesterday = competitionDay(new Date(Date.parse(now) - 86_400_000).toISOString());
  const groups = new Map<string, FeedGroup>();
  const sorted = [...moments].sort(
    (a, b) => b.happenedAt.localeCompare(a.happenedAt) || a.key.localeCompare(b.key),
  );
  for (const moment of sorted) {
    const day = competitionDay(moment.happenedAt);
    const title: FeedGroupTitle =
      day === today
        ? { kind: "tonight", competitionName: moment.competitionName ?? null }
        : day === yesterday
          ? { kind: "yesterday" }
          : { kind: "day", day };
    const id = title.kind === "tonight" ? `${day}:${title.competitionName ?? ""}` : day;
    const group = groups.get(id) ?? { id, title, moments: [] };
    group.moments.push(moment);
    groups.set(id, group);
  }
  return [...groups.values()];
}

/** The first `count` moments of the feed, latest first, in their groups: « Voir plus » shows more. */
export function firstMoments(groups: FeedGroup[], count: number): FeedGroup[] {
  let left = count;
  return groups.flatMap((group) => {
    if (left <= 0) return [];
    const moments = group.moments.slice(0, left);
    left -= moments.length;
    return [{ ...group, moments }];
  });
}
