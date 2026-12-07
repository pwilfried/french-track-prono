import type { ErrorCounter } from "@/application/app-health";

/** Test double of the ErrorCounter port (#1294): a set count, null as without a token. */
export function createInMemoryErrorCounter(count: number | null): ErrorCounter {
  return {
    async lastDay() {
      return count;
    },
  };
}
