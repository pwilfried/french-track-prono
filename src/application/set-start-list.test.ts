import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  setStartList,
  type StartListEntry,
  type StartListOutcome,
  type StartListPick,
  type StartListRepository,
} from "./set-start-list";

function repository(outcome: StartListOutcome = "saved", picks: StartListPick[] = []) {
  const stored = new Map<string, StartListEntry[]>();
  const startLists: StartListRepository = {
    candidates: async () => [],
    find: async (eventId) => stored.get(eventId) ?? [],
    replace: async (eventId, entries, confirmed) => {
      const listed = [...confirmed, ...entries.map((e) => e.athleteId)];
      if (picks.some((p) => !listed.includes(p.athleteId))) return "to_confirm";
      if (outcome === "saved") stored.set(eventId, entries);
      return outcome;
    },
    picks: async () => picks,
    promote: async () => "not_admin",
  };
  return { startLists, stored };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error);
  }
};

const eight = Array.from({ length: 8 }, (_, i) => ({ athleteId: `a${i}`, seasonBest: null }));

describe("setStartList", () => {
  it("saves the eight athletes of a final, with their season bests trimmed", async () => {
    const { startLists, stored } = repository();
    const entries = [{ athleteId: "a0", seasonBest: " 10.72 " }, ...eight.slice(1)];

    await setStartList({ startLists }).execute({ eventId: "e1", entries });

    expect(stored.get("e1")).toHaveLength(8);
    expect(stored.get("e1")![0]).toEqual({ athleteId: "a0", seasonBest: "10.72" });
  });

  it("stores a blank season best as unknown", async () => {
    const { startLists, stored } = repository();

    await setStartList({ startLists }).execute({
      eventId: "e1",
      entries: [{ athleteId: "a0", seasonBest: "  " }],
    });

    expect(stored.get("e1")).toEqual([{ athleteId: "a0", seasonBest: null }]);
  });

  it("refuses an empty list or a duplicate with START_LIST_INVALID, and stores nothing", async () => {
    const { startLists, stored } = repository();
    const useCase = setStartList({ startLists });

    expect(await codeOf(useCase.execute({ eventId: "e1", entries: [] }))).toBe(
      "START_LIST_INVALID",
    );
    expect(await codeOf(useCase.execute({ eventId: "e1", entries: [...eight, eight[0]!] }))).toBe(
      "START_LIST_INVALID",
    );
    expect(stored.size).toBe(0);
  });

  it("saves a final of 90 entrants from a program PDF once an athlete is taken off (#3354)", async () => {
    const { startLists, stored } = repository();
    const imported = Array.from({ length: 90 }, (_, i) => ({
      athleteId: `m${i}`,
      seasonBest: null,
    }));

    expect(
      await setStartList({ startLists }).execute({ eventId: "e1", entries: imported.slice(1) }),
    ).toEqual({ saved: true });

    expect(stored.get("e1")).toHaveLength(89);
  });

  it("names the athletes players picked who are off the list, and saves once confirmed", async () => {
    const gone = { athleteId: "gone", name: "Forfait Inventée", players: 3 };
    const { startLists, stored } = repository("saved", [
      gone,
      { athleteId: "a0", name: "Partante Inventée", players: 5 },
    ]);
    const useCase = setStartList({ startLists });

    expect(await useCase.execute({ eventId: "e1", entries: eight })).toEqual({
      saved: false,
      toConfirm: [gone],
    });
    expect(stored.size).toBe(0);

    expect(await useCase.execute({ eventId: "e1", entries: eight, confirmed: ["gone"] })).toEqual({
      saved: true,
    });
    expect(stored.get("e1")).toHaveLength(8);
  });

  it("refuses a player who is not admin with NOT_ADMIN", async () => {
    const { startLists } = repository("not_admin");

    expect(
      await codeOf(setStartList({ startLists }).execute({ eventId: "e1", entries: eight })),
    ).toBe("NOT_ADMIN");
  });

  it("refuses to remove an athlete ranked, or predicted in a locked event, with START_LIST_IN_USE", async () => {
    const { startLists } = repository("athlete_in_use");

    expect(
      await codeOf(setStartList({ startLists }).execute({ eventId: "e1", entries: eight })),
    ).toBe("START_LIST_IN_USE");
  });
});
