import type { GameMomentRepository } from "@/application/game-moments";
import { DEFAULT_BIB, type Bib } from "@/domain/bib";
import type { GameEvening, GameMoment, ShownGameMoment } from "@/domain/game-moments";

type Stored = GameMoment & { competitionSlug: string };

type World = {
  competitions: Record<string, { name: string; evenings: GameEvening[] }>;
  players: Record<string, { pseudo: string; bib?: Bib; clubId?: string }>;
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

  const shown = (m: Stored, viewerId: string): ShownGameMoment | null => {
    const player = m.subjectId ? world.players[m.subjectId] : undefined;
    const isClub = m.kind === "club_leader";
    if (!isClub && m.subjectId && (blocked.has(m.subjectId) || !player)) return null;
    const other =
      m.otherId && !blocked.has(m.otherId) && !isClub ? world.players[m.otherId] : undefined;
    return {
      key: m.key,
      kind: m.kind,
      day: m.day,
      competitionName: world.competitions[m.competitionSlug]?.name ?? "",
      competitionSlug: m.competitionSlug,
      isMe: isClub
        ? world.players[viewerId]?.clubId === m.subjectId
        : m.kind === "rare_podium"
          ? false
          : m.subjectId === viewerId,
      ...(player && !isClub ? { pseudo: player.pseudo, bib: player.bib ?? DEFAULT_BIB } : {}),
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
