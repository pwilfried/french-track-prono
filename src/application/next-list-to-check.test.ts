import { describe, expect, it } from "vitest";

import { nextListToCheck } from "./next-list-to-check";
import { UseCaseError } from "./errors";

const event = { eventSlug: "semi-1", athleteIds: ["a1", "a2", "a3"] };

/** A semi-final and where it leads: `next` null is a round whose next one is not chosen. */
const ports = (next: { entries: string[]; withdrawn?: string[] } | null) => {
  const ref = (athleteId: string) => ({ athleteId, name: athleteId });
  return {
    competitions: {
      nextRounds: async () => [
        { slug: "final", round: "final" as const, startsAt: "", chosen: next !== null },
      ],
    },
    events: {
      findBySlug: async (_: string | null, slug: string) =>
        next && slug === "final"
          ? { entries: next.entries.map(ref), withdrawn: next.withdrawn?.map(ref), results: [] }
          : null,
    },
  } as unknown as Parameters<typeof nextListToCheck>[0];
};

describe("nextListToCheck", () => {
  it("asks to check the next start list once an athlete of the round is on it", async () => {
    expect(await nextListToCheck(ports({ entries: ["b1", "a2"] })).execute(event)).toBe(true);
  });

  it("asks nothing before anybody of the round qualified", async () => {
    expect(await nextListToCheck(ports({ entries: [] })).execute(event)).toBe(false);
    expect(await nextListToCheck(ports({ entries: ["b1"] })).execute(event)).toBe(false);
  });

  it("does not count an athlete withdrawn from the next round", async () => {
    const next = { entries: ["a2"], withdrawn: ["a2"] };
    expect(await nextListToCheck(ports(next)).execute(event)).toBe(false);
  });

  it("asks nothing when the next round is not chosen", async () => {
    expect(await nextListToCheck(ports(null)).execute(event)).toBe(false);
  });

  it("asks nothing when two rounds could follow and none is chosen", async () => {
    const undecided = ports({ entries: ["a1"] });
    undecided.competitions.nextRounds = async () =>
      ["final", "final-2"].map((slug) => ({
        slug,
        round: "final" as const,
        startsAt: "",
        chosen: false,
      }));
    expect(await nextListToCheck(undecided).execute(event)).toBe(false);
  });

  it("asks nothing when the next round was deleted meanwhile", async () => {
    const deleted = ports({ entries: ["a1"] });
    deleted.events.findBySlug = async () => null;
    expect(await nextListToCheck(deleted).execute(event)).toBe(false);
  });

  it("asks nothing when the next round cannot be read: the result itself is saved", async () => {
    const failing = ports({ entries: ["a1"] });
    failing.competitions.nextRounds = async () => {
      throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
    };
    expect(await nextListToCheck(failing).execute(event)).toBe(false);
  });
});
