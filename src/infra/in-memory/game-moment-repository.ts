import type { GameMomentRepository } from "@/application/game-moments";
import type { Contender, GameEvening, GameMoment, ShownGameMoment } from "@/domain/game-moments";
import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";

/** A moment of the end of the season has no competition. */
type Stored = GameMoment & { competitionSlug?: string };

type World = {
  competitions: Record<string, { name: string; evenings: GameEvening[] }>;
  /** The general ranking of each season over, as the database would add it up. */
  seasons?: Record<number, { podium: Contender[]; clubs: Contender[] }>;
  players: Record<string, { pseudo: string; outfit?: Outfit; clubId?: string }>;
  clubs?: Record<string, { name: string }>;
};

/**
 * Test double of the GameMomentRepository port: one store, seen by each player through
 * `as(viewerId)` (an admin through `as(id, { admin: true })`). The evenings of each competition
 * are given, as the database would add them up.
 */
export function createInMemoryGameMomentStore(world: World): {
  as(viewerId: string, options?: { admin?: boolean }): GameMomentRepository;
  stored(): Stored[];
  setEvenings(competitionSlug: string, evenings: GameEvening[]): void;
  block(userId: string): void;
} {
  let stored: Stored[] = [];
  const blocked = new Set<string>();
  const sameFact = (a: Stored, b: Stored) => JSON.stringify(a) === JSON.stringify(b);

  const podiumOf = (m: Stored, viewerId: string) =>
    (m.podium ?? []).flatMap((c) => {
      const p = world.players[c.id];
      return p && !blocked.has(c.id)
        ? [
            {
              pseudo: p.pseudo,
              outfit: p.outfit ?? DEFAULT_OUTFIT,
              points: c.points,
              rank: c.rank,
              isMe: c.id === viewerId,
            },
          ]
        : [];
    });

  const shown = (m: Stored, viewerId: string): ShownGameMoment | null => {
    if (m.kind === "season_podium") {
      const podium = podiumOf(m, viewerId);
      if (podium.length === 0) return null;
      return {
        key: m.key,
        kind: m.kind,
        day: m.day,
        season: m.season,
        isMe: podium.some((s) => s.isMe),
        podium,
      };
    }
    const player = m.subjectId ? world.players[m.subjectId] : undefined;
    const isClub = m.kind === "club_leader" || m.kind === "season_club";
    if (!isClub && m.subjectId && (blocked.has(m.subjectId) || !player)) return null;
    const other =
      m.otherId && !blocked.has(m.otherId) && !isClub ? world.players[m.otherId] : undefined;
    return {
      key: m.key,
      kind: m.kind,
      day: m.day,
      ...(m.competitionSlug
        ? {
            competitionName: world.competitions[m.competitionSlug]?.name ?? "",
            competitionSlug: m.competitionSlug,
          }
        : {}),
      ...(m.season !== undefined ? { season: m.season } : {}),
      isMe: isClub
        ? world.players[viewerId]?.clubId === m.subjectId
        : m.kind === "rare_podium"
          ? false
          : m.subjectId === viewerId,
      ...(player && !isClub
        ? { pseudo: player.pseudo, outfit: player.outfit ?? DEFAULT_OUTFIT }
        : {}),
      ...(other ? { otherPseudo: other.pseudo } : {}),
      ...(isClub && m.subjectId ? { clubName: world.clubs?.[m.subjectId]?.name ?? "" } : {}),
      ...(isClub && m.otherId ? { otherClubName: world.clubs?.[m.otherId]?.name ?? "" } : {}),
      ...(m.points !== undefined ? { points: m.points } : {}),
      ...(m.otherPoints !== undefined && (other || isClub) ? { otherPoints: m.otherPoints } : {}),
      ...(m.animal ? { animal: m.animal } : {}),
      ...(m.eventId ? { eventSlug: m.eventId } : {}),
      ...(m.finders !== undefined ? { finders: m.finders, predictions: m.predictions } : {}),
    };
  };

  const as = (viewerId: string, options: { admin?: boolean } = {}): GameMomentRepository => ({
    async evenings(competitionSlug) {
      if (!options.admin) return "not_admin";
      return world.competitions[competitionSlug]?.evenings ?? [];
    },

    async publish(competitionSlug, days, moments) {
      if (!options.admin) return "not_admin";
      const keys = new Set(moments.map((m) => m.key));
      stored = stored.filter(
        (s) =>
          !days.includes(s.day) ||
          s.season !== undefined ||
          (s.kind === "rare_podium" && s.competitionSlug !== competitionSlug) ||
          keys.has(s.key),
      );
      let count = 0;
      for (const moment of moments) {
        const next = { ...moment, competitionSlug };
        const at = stored.findIndex((s) => s.key === moment.key);
        if (at === -1) stored.push(next);
        else if (!sameFact(stored[at], next)) stored[at] = next;
        else continue;
        count += 1;
      }
      return count;
    },

    async season(season) {
      if (!options.admin) return "not_admin";
      return world.seasons?.[season] ?? { podium: [], clubs: [] };
    },

    async publishSeason(season, moments) {
      if (!options.admin) return "not_admin";
      const keys = new Set(moments.map((m) => m.key));
      stored = stored.filter((s) => s.season !== season || keys.has(s.key));
      let count = 0;
      for (const moment of moments) {
        const at = stored.findIndex((s) => s.key === moment.key);
        if (at === -1) stored.push(moment);
        else if (!sameFact(stored[at], moment)) stored[at] = moment;
        else continue;
        count += 1;
      }
      return count;
    },

    async latest() {
      return [...stored]
        .sort((a, b) => b.day.localeCompare(a.day) || a.key.localeCompare(b.key))
        .flatMap((m) => shown(m, viewerId) ?? []);
    },
  });

  return {
    as,
    stored: () => stored,
    setEvenings(competitionSlug, evenings) {
      world.competitions[competitionSlug]!.evenings = evenings;
    },
    block(userId) {
      blocked.add(userId);
    },
  };
}
