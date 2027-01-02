import { describe, expect, it } from "vitest";

// The start list paste (#2183), all or nothing, run on the in-memory fake of this layer (the
// application layer cannot import it).

import { UseCaseError } from "@/application/errors";
import { importStartList, type ImportEntry } from "@/application/import-start-list";

import { createInMemoryStartListStore } from "./index";

function world(isAdmin = true) {
  const store = createInMemoryStartListStore([
    { athleteId: "a1", name: "Inventée Connue", countryCode: "FRA", gender: "F" },
    { athleteId: "a2", name: "Autre Connue", countryCode: "BEL", gender: "F" },
  ]);
  store.setGender("e1", "F");
  const startLists = store.session({ isAdmin });
  const run = (entries: ImportEntry[], confirmed?: string[]) =>
    importStartList({ startLists }).execute({ eventId: "e1", entries, confirmed });
  return { store, startLists, run };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error);
  }
};

const created = (store: ReturnType<typeof world>["store"]) =>
  store.athletes().filter((a) => a.athleteId.startsWith("athlete-new"));

const fresh = (name: string, countryCode = "FRA"): ImportEntry => ({
  newAthlete: { name, countryCode },
  seasonBest: null,
});

describe("importStartList", () => {
  it("names a predicted athlete left out of the paste, and creates nobody until confirmed (#3049)", async () => {
    const { store, startLists, run } = world();
    await run([
      { athleteId: "a1", seasonBest: null },
      { athleteId: "a2", seasonBest: null },
    ]);
    store.pick("e1", "a2", 4);
    const paste = [{ athleteId: "a1", seasonBest: null }, fresh("Finaliste Inventée", "FRA")];

    expect(await run(paste)).toEqual({
      saved: false,
      toConfirm: [{ athleteId: "a2", name: "Autre Connue", players: 4 }],
    });
    expect(created(store)).toEqual([]);

    expect(await run(paste, ["a2"])).toEqual({ saved: true });
    expect((await startLists.find("e1")).map((e) => e.athleteId)).toEqual(["a1", "athlete-new-3"]);
  });

  it("creates the new athletes and saves the whole start list with season bests", async () => {
    const { store, startLists, run } = world();

    await run([{ athleteId: "a1", seasonBest: " 10.71 " }, fresh("  Gémima   Joseph ", "fra")]);

    expect(created(store)).toEqual([
      { athleteId: "athlete-new-3", name: "Gémima Joseph", countryCode: "FRA", gender: "F" },
    ]);
    expect(await startLists.find("e1")).toEqual([
      { athleteId: "a1", seasonBest: "10.71" },
      { athleteId: "athlete-new-3", seasonBest: null },
    ]);
  });

  it("refuses a new athlete without a three-letter country, and creates nobody", async () => {
    const { store, run } = world();

    expect(await codeOf(run([fresh("Sans Pays", "")]))).toBe("IMPORT_COUNTRY_MISSING");
    expect(created(store)).toEqual([]);
  });

  it.each([
    ["a name over 120 characters", "a".repeat(121)],
    ["a one-letter name", "X"],
    ["a name with angle brackets", "<b>Evil</b> Name"],
    ["a name with a control character", "Nom\u0007 Ctrl"],
    ["a name without Latin letters", "Иван Петров"],
  ])("refuses %s as invalid, and creates nobody", async (_, name) => {
    const { store, run } = world();

    expect(await codeOf(run([{ athleteId: "a1", seasonBest: null }, fresh(name)]))).toBe(
      "IMPORT_ATHLETE_INVALID",
    );
    expect(created(store)).toEqual([]);
  });

  it("refuses a name already in the catalogue as a duplicate", async () => {
    const { store, run } = world();

    expect(await codeOf(run([fresh("INVENTEE connue")]))).toBe("IMPORT_ATHLETE_DUPLICATE");
    expect(created(store)).toEqual([]);
  });

  it("refuses the same new name twice in one paste, and creates neither", async () => {
    const { store, run } = world();

    expect(await codeOf(run([fresh("Jumelle Inventée"), fresh("Jumelle Inventee")]))).toBe(
      "IMPORT_ATHLETE_DUPLICATE",
    );
    expect(created(store)).toEqual([]);
  });

  it("leaves no new athlete when the start list is refused", async () => {
    const { store, startLists, run } = world();
    await run([{ athleteId: "a1", seasonBest: null }]);
    store.markInUse("e1", ["a1"]);

    expect(await codeOf(run([fresh("Perdue Inventée")]))).toBe("START_LIST_IN_USE");
    expect(created(store)).toEqual([]);
    expect(await startLists.find("e1")).toEqual([{ athleteId: "a1", seasonBest: null }]);
  });

  it("refuses an empty import with START_LIST_INVALID", async () => {
    const { run } = world();

    expect(await codeOf(run([]))).toBe("START_LIST_INVALID");
  });

  it("refuses the same known athlete twice with START_LIST_INVALID", async () => {
    const { run } = world();

    expect(
      await codeOf(
        run([
          { athleteId: "a1", seasonBest: null },
          { athleteId: "a1", seasonBest: null },
        ]),
      ),
    ).toBe("START_LIST_INVALID");
  });

  const crowd = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      fresh(`Inventée ${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}`),
    );

  it("creates 100 new athletes at once, and names the limit beyond (#3354)", async () => {
    const { store, run } = world();

    expect(await codeOf(run(crowd(101)))).toBe("IMPORT_TOO_MANY_NEW");
    expect(created(store)).toEqual([]);

    expect(await run(crowd(100))).toEqual({ saved: true });
    expect(created(store)).toHaveLength(100);
  });

  it("refuses a player who is not admin with NOT_ADMIN", async () => {
    const { store, run } = world(false);

    expect(await codeOf(run([fresh("Nouvelle Inventée")]))).toBe("NOT_ADMIN");
    expect(created(store)).toEqual([]);
  });
});
