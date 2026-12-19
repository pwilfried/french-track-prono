import {
  badgeProgress,
  raisedBadges,
  type Badge,
  type BadgeLevel,
  type BadgeProgress,
  type StoredLevels,
} from "@/domain/badges";
import { groupEventsByDay } from "@/domain/event-list";
import { badgeMoments, type BadgeMoment } from "@/domain/manager-moments";

import type { MySeasonData, MySeasonReader } from "./my-season-data";

/**
 * Port: the badge levels a player has won and been shown (#821). Real adapter = Supabase, fake =
 * in memory. A level is never lowered, never removed.
 */
export interface BadgeLevelRepository {
  levels(userId: string): Promise<StoredLevels>;
  /** Raises each badge to the level given; a lower level than the stored one is ignored. */
  raise(userId: string, levels: { badge: Badge; level: BadgeLevel }[]): Promise<void>;
  /**
   * Tells the levels the signed-in player holds in the feed of each of their leagues, prediction
   * and Manager (#875); a fact already told, or a level not held, is left out. Returns how many
   * moments are new.
   */
  publishMoments(moments: BadgeMoment[]): Promise<number>;
}

type Ports = {
  season: MySeasonReader;
  levels: BadgeLevelRepository;
};

type Input = { userId: string; competitionSlugs: string[] };

/** The badges of the profile, and the levels won since the last ones shown (to celebrate). */
export type MyBadges = {
  progress: BadgeProgress[];
  raised: { badge: Badge; level: BadgeLevel }[];
};

/** The finals of each competition grouped by day: heats never count for « every event of a day ». */
function finalDays(finals: MySeasonData["finals"]): string[][] {
  const byCompetition = new Map<string, MySeasonData["finals"]>();
  for (const f of finals)
    byCompetition.set(f.competitionSlug, [...(byCompetition.get(f.competitionSlug) ?? []), f]);
  return [...byCompetition.values()].flatMap((list) =>
    groupEventsByDay([...list].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))).map(
      (d) => d.events.map((e) => e.eventId),
    ),
  );
}

/**
 * Where the player stands on each badge over the season (rules in src/domain/badges.ts), read in
 * one call whatever the number of competitions (#1853).
 */
async function readBadges(ports: Ports, input: Input): Promise<MyBadges> {
  const [data, stored] = await Promise.all([
    ports.season.read(input.userId, input.competitionSlugs),
    ports.levels.levels(input.userId),
  ]);
  const progress = badgeProgress(
    {
      myLines: data.lines,
      computedEvents: data.computedEvents.map(({ eventId, startsAt }) => ({ eventId, startsAt })),
      frenchWinnerEvents: new Set(data.frenchWinnerEventIds),
      days: finalDays(data.finals),
      predictedEventIds: new Set(data.predictedEventIds),
    },
    stored,
  );
  return { progress, raised: raisedBadges(progress, stored) };
}

/** The profile's badges. Reading never writes: a new level stays to celebrate until it is seen. */
export function getMyBadges(ports: Ports) {
  return {
    execute: (input: Input): Promise<MyBadges> => readBadges(ports, input),
  };
}

/**
 * The player has seen the celebration: the levels won are stored, so it is shown once and never
 * lost, then told in the feeds of their leagues (#875). The levels are counted again here, never
 * taken from the browser.
 */
export function markBadgesSeen(ports: Ports) {
  return {
    async execute(input: Input): Promise<void> {
      const { raised } = await readBadges(ports, input);
      if (raised.length === 0) return;
      await ports.levels.raise(input.userId, raised);
      await ports.levels.publishMoments(badgeMoments(input.userId, raised));
    },
  };
}
