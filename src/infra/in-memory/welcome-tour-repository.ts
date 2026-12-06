import type { WelcomeTourRepository } from "@/application/welcome-tour";

/** Test double of the WelcomeTourRepository port. */
export function createInMemoryWelcomeTourRepository(): WelcomeTourRepository {
  const byUser = new Map<string, Date>();
  return {
    async seenAt(userId) {
      const at = byUser.get(userId);
      return at ? new Date(at) : null;
    },
    async markSeen(userId, at) {
      byUser.set(userId, new Date(at));
    },
  };
}
