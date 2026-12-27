import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { LeagueMomentRepository, MomentLeague } from "@/application/league-moments";
import { BADGE_LEVELS, BADGES, type Badge, type BadgeLevel } from "@/domain/badges";
import { ANIMALS, type Animal } from "@/domain/band";
import { bibOf } from "@/domain/bib";
import { inScreenOrder, type LeagueFamily } from "@/domain/league-families";
import { isPredictionJoker } from "@/domain/league-jokers";
import { isMomentKind, type FeedMoment, type FeedTrophy } from "@/domain/league-moments";

import { leaguePlaysOf, type LeaguePlayRow } from "./league-plays";
import { periodsOf, type MemberPeriodsJson } from "./member-periods";

/** A league as admin_moment_leagues and admin_league_counting give it. */
export type LeagueRow = {
  id: string;
  competitions: { slug: string; added_at: string | null }[] | null;
  families: { family: LeagueFamily; added_at: string | null }[];
  members:
    | ({ user_id: string; joined_at: string | null; counted?: string[] } & MemberPeriodsJson)[]
    | null;
  jokers?: LeaguePlayRow[];
};

/** A moment as the database gives it; the Manager feed (#875) gives no event, nor other player. */
export type FeedRow = {
  key: string;
  kind: string;
  happened_at: string;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  other_pseudo?: string | null;
  competition_name?: string | null;
  discipline?: string | null;
  gender?: string | null;
  data: {
    length?: number;
    price?: number;
    badge?: string;
    level?: string;
    scores?: [number, number];
    /** A trophy moment (#1134); the feed gives the pseudos of the podium. */
    trophy?: string;
    /** The jokers added and taken out by the creator (#2043). */
    jokers_added?: string[];
    jokers_removed?: string[];
    animal?: string;
    points?: number;
    podium?: { pseudo: string; metal: string }[];
    /** A podium made again (#1316). */
    updated?: boolean;
    /** A departure (#1202): removed by the creator or the admin. */
    removed?: boolean;
    /** A sabotage (#1262): the target's points before it; a mirror: the leader's points. */
    before?: number;
    leader_points?: number;
  };
};

const iso = (value: string) => new Date(value).toISOString();
const isGender = (gender: string | null | undefined): gender is "F" | "M" | "X" =>
  gender === "F" || gender === "M" || gender === "X";

export function leagueOf(row: LeagueRow): MomentLeague {
  const competitions = row.competitions ?? [];
  const dated = competitions.flatMap((c) => (c.added_at ? [[c.slug, iso(c.added_at)] as const] : []));
  return {
    id: row.id,
    competitionSlugs: competitions.map((c) => c.slug).sort(),
    ...(dated.length > 0 ? { competitionAddedAt: Object.fromEntries(dated) } : {}),
    ...(row.families.length > 0
      ? {
          families: inScreenOrder(
            row.families.map((f) => ({
              family: f.family,
              addedAt: f.added_at === null ? null : iso(f.added_at),
            })),
          ),
        }
      : {}),
    members: (row.members ?? []).map((m) => ({
      userId: m.user_id,
      ...(m.joined_at ? { joinedAt: iso(m.joined_at) } : {}),
      countedEvents: m.counted ?? [],
      ...periodsOf(m),
    })),
    jokerPlays: leaguePlaysOf(row.jokers),
  };
}

const isBadge = (badge: unknown): badge is Badge => BADGES.includes(badge as Badge);
const isLevel = (level: unknown): level is BadgeLevel => BADGE_LEVELS.includes(level as BadgeLevel);

const TROPHIES: FeedTrophy["kind"][] = ["league", "manager", "chrono", "record"];
const METALS = ["gold", "silver", "bronze"] as const;
type PodiumMetal = (typeof METALS)[number];

/** The trophy of a moment, when the app knows it (#1134). */
function trophyOf(data: FeedRow["data"]): FeedTrophy | null {
  const kind = TROPHIES.find((k) => k === data.trophy);
  if (!kind) return null;
  const podium = (data.podium ?? []).flatMap((p) =>
    METALS.includes(p.metal as PodiumMetal)
      ? [{ pseudo: p.pseudo, metal: p.metal as PodiumMetal }]
      : [],
  );
  return {
    kind,
    ...(ANIMALS.includes(data.animal as Animal) ? { animal: data.animal as Animal } : {}),
    ...(typeof data.points === "number" ? { points: data.points } : {}),
    ...(podium.length > 0 ? { podium } : {}),
    ...(data.updated === true ? { updated: true as const } : {}),
  };
}

/** A moment of a feed; a kind, a badge, a level or a trophy the app no longer knows is left out. */
export function momentOf(row: FeedRow): FeedMoment | null {
  if (!isMomentKind(row.kind)) return null;
  const { length, price, badge, level, scores, removed, before, points } = row.data ?? {};
  const told = row.kind === "sabotage" || row.kind === "mirror";
  const trophy = row.kind === "trophy" ? trophyOf(row.data ?? {}) : null;
  if (row.kind === "trophy" && !trophy) return null;
  return {
    key: row.key,
    kind: row.kind,
    happenedAt: iso(row.happened_at),
    pseudo: row.pseudo,
    bib: bibOf(row.bib_number, row.bib_color),
    ...(row.other_pseudo ? { otherPseudo: row.other_pseudo } : {}),
    ...(row.competition_name ? { competitionName: row.competition_name } : {}),
    ...(row.discipline && isGender(row.gender)
      ? { event: { discipline: row.discipline, gender: row.gender } }
      : {}),
    ...(typeof length === "number" ? { length } : {}),
    ...(typeof price === "number" ? { price } : {}),
    ...(isBadge(badge) ? { badge } : {}),
    ...(isLevel(level) ? { level } : {}),
    ...(scores ? { scores } : {}),
    ...(trophy ? { trophy } : {}),
    ...(row.kind === "member_left" && removed === true ? { removed: true } : {}),
    ...(told && typeof points === "number" ? { points } : {}),
    ...(row.kind === "sabotage" && typeof before === "number" ? { before } : {}),
    ...(row.kind === "jokers_changed"
      ? {
          jokers: {
            added: (row.data.jokers_added ?? []).filter(isPredictionJoker),
            removed: (row.data.jokers_removed ?? []).filter(isPredictionJoker),
          },
        }
      : {}),
    ...(row.kind === "mirror" && typeof row.data.leader_points === "number"
      ? { leaderPoints: row.data.leader_points }
      : {}),
  };
}

/**
 * The admin's session publishes (admin_ functions check it); a member's session reads the feed,
 * row level security shows someone outside the league nothing.
 */
export function createSupabaseLeagueMomentRepository(client: SupabaseClient): LeagueMomentRepository {
  return {
    async leaguesOf(competitionSlug) {
      const { data, error } = await client.rpc("admin_moment_leagues", {
        p_competition: competitionSlug,
      });
      if (error) {
        if (error.code === "42501") return "not_admin";
        throw new UseCaseError("LEAGUES_UNAVAILABLE");
      }
      return (data as LeagueRow[]).map(leagueOf);
    },

    async publish(leagueId, moments) {
      const { data, error } = await client.rpc("admin_publish_league_moments", {
        p_league: leagueId,
        p_moments: moments.map((m) => ({
          key: m.key,
          kind: m.kind,
          user_id: m.userId,
          event_id: m.eventId,
          ...(m.otherUserId ? { other_user_id: m.otherUserId } : {}),
          data: {
            ...(m.length !== undefined ? { length: m.length } : {}),
            ...(m.before !== undefined ? { before: m.before } : {}),
            ...(m.leaderPoints !== undefined ? { leader_points: m.leaderPoints } : {}),
            ...(m.points !== undefined ? { points: m.points } : {}),
          },
        })),
      });
      if (error) {
        if (error.code === "42501") return "not_admin";
        throw new UseCaseError("LEAGUES_UNAVAILABLE");
      }
      return data as number;
    },

    async feed(leagueId) {
      const { data, error } = await client.rpc("league_feed", { p_league: leagueId });
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return ((data ?? []) as FeedRow[]).flatMap((row) => momentOf(row) ?? []);
    },
  };
}
