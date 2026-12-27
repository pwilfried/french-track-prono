import type { MomentReactionRepository } from "@/application/moment-reactions";
import type { MomentResponse } from "@/domain/moment-reactions";
import type { Outfit } from "@/domain/outfit";

type Stored = {
  id: string;
  leagueId: string;
  momentKey: string;
  userId: string;
  kind: "emoji" | "message";
  code: string;
  createdAt: number;
};

type Report = { reactionId: string; userId: string };

/**
 * Test double of the MomentReactionRepository port: one store, seen by each player through
 * `as(viewerId)`. Same rules as the database: members only, one reaction of each sort, one message
 * per player and moment.
 */
export function createInMemoryMomentReactionStore(world: {
  leagues: { id: string; members: string[] }[];
  moments: { leagueId: string; key: string }[];
  pseudos?: Record<string, string>;
  /** What every player wears. */
  outfit?: Outfit;
}): { as(viewerId: string): MomentReactionRepository } {
  const stored: Stored[] = [];
  const reports: Report[] = [];
  let next = 0;
  const isMember = (leagueId: string, userId: string) =>
    world.leagues.some((l) => l.id === leagueId && l.members.includes(userId));

  const as = (viewerId: string): MomentReactionRepository => {
    const allowed = (leagueId: string, key: string) =>
      isMember(leagueId, viewerId) &&
      world.moments.some((m) => m.leagueId === leagueId && m.key === key);
    const add = (leagueId: string, momentKey: string, kind: Stored["kind"], code: string) =>
      stored.push({
        id: `reaction-${++next}`,
        leagueId,
        momentKey,
        userId: viewerId,
        kind,
        code,
        createdAt: next,
      });
    const remove = (test: (s: Stored) => boolean) => {
      const index = stored.findIndex((s) => test(s) && s.userId === viewerId);
      if (index >= 0) stored.splice(index, 1);
    };

    return {
      async list(leagueId) {
        if (!isMember(leagueId, viewerId)) return [];
        return stored
          .filter((s) => s.leagueId === leagueId)
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((s): MomentResponse => ({
            id: s.id,
            momentKey: s.momentKey,
            kind: s.kind,
            code: s.code,
            pseudo: world.pseudos?.[s.userId] ?? s.userId,
            ...(world.outfit ? { outfit: world.outfit } : {}),
            mine: s.userId === viewerId,
            reported: reports.some((r) => r.reactionId === s.id && r.userId === viewerId),
          }));
      },

      async addReaction(leagueId, momentKey, reaction) {
        if (!allowed(leagueId, momentKey)) return "refused";
        const has = stored.some(
          (s) =>
            s.leagueId === leagueId &&
            s.momentKey === momentKey &&
            s.userId === viewerId &&
            s.kind === "emoji" &&
            s.code === reaction,
        );
        if (!has) add(leagueId, momentKey, "emoji", reaction);
        return "done";
      },

      async removeReaction(leagueId, momentKey, reaction) {
        if (!allowed(leagueId, momentKey)) return "refused";
        remove(
          (s) =>
            s.leagueId === leagueId &&
            s.momentKey === momentKey &&
            s.kind === "emoji" &&
            s.code === reaction,
        );
        return "done";
      },

      async sendMessage(leagueId, momentKey, message) {
        if (!allowed(leagueId, momentKey)) return "refused";
        remove((s) => s.leagueId === leagueId && s.momentKey === momentKey && s.kind === "message");
        add(leagueId, momentKey, "message", message);
        return "done";
      },

      async report(reactionId) {
        const item = stored.find((s) => s.id === reactionId);
        if (!item || !isMember(item.leagueId, viewerId)) return "unknown";
        if (!reports.some((r) => r.reactionId === reactionId && r.userId === viewerId))
          reports.push({ reactionId, userId: viewerId });
        return "done";
      },
    };
  };

  return { as };
}
