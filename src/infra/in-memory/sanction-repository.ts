import type { SanctionRepository } from "@/application/sanctions";
import type { Sanction } from "@/domain/sanction";

/** Test double of the SanctionRepository port: one store, a session per player. */
export function createInMemorySanctionStore() {
  const all: (Omit<Sanction, "running"> & { playerId: string })[] = [];
  const running = (s: Omit<Sanction, "running">) =>
    s.kind === "suspension" && (s.endsAt === null || s.endsAt.getTime() > Date.now());
  return {
    add(playerId: string, sanction: Omit<Sanction, "id" | "running" | "read" | "newPseudo">) {
      all.push({ ...sanction, newPseudo: null, id: crypto.randomUUID(), read: false, playerId });
    },
    session(playerId: string): SanctionRepository {
      return {
        async listMine() {
          return all
            .filter((s) => s.playerId === playerId)
            .map(({ id, kind, reason, startsAt, endsAt, read, newPseudo }) => {
              const sanction = { id, kind, reason, startsAt, endsAt, read, newPseudo };
              return { ...sanction, running: running(sanction) };
            });
        },
        async markRead(id) {
          const sanction = all.find((s) => s.id === id && s.playerId === playerId);
          if (sanction && !running(sanction)) sanction.read = true;
        },
      };
    },
  };
}
