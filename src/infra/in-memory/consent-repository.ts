import type { ConsentRepository } from "@/application/consents";
import type { Acceptance } from "@/domain/consent";

/** Test double of the ConsentRepository port: one store per player, add only. */
export function createInMemoryConsentRepository(
  now: () => Date = () => new Date(),
): ConsentRepository {
  const rows = new Map<string, Acceptance[]>();
  return {
    async listMine(userId) {
      return (rows.get(userId) ?? []).map((a) => ({ ...a, acceptedAt: new Date(a.acceptedAt) }));
    },
    async accept(userId, texts) {
      const mine = rows.get(userId) ?? [];
      for (const { text, version } of texts) {
        if (!mine.some((a) => a.text === text && a.version === version)) {
          mine.push({ text, version, acceptedAt: now() });
        }
      }
      rows.set(userId, mine);
    },
  };
}
