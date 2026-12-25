import { describe, expect, it } from "vitest";

import type { Discipline } from "@/domain/discipline";

import {
  createDiscipline,
  deleteDiscipline,
  listDisciplines,
  reviewDisciplines,
  setDisciplineRules,
  type DisciplineRepository,
} from "./disciplines";
import { UseCaseError } from "./errors";

const discipline = (name: string, family: Discipline["family"], tolerance = 0.05): Discipline => ({
  name,
  family,
  unit: family === "throws" ? "distance" : "time",
  lowerIsBetter: family !== "throws",
  tolerance,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
});

function repository(isAdmin = true) {
  const stored = [
    discipline("Javelot", "throws", 0.5),
    discipline("200 m", "sprint"),
    discipline("100 m", "sprint"),
  ];
  const disciplines: DisciplineRepository = {
    list: async () => stored.map((d) => ({ ...d })),
    saveRules: async ({ name, wholeFamily, tolerance, chronoMargin, markRange }) => {
      if (!isAdmin) return "not_admin";
      const found = stored.find((d) => d.name === name);
      if (!found) return "unknown";
      for (const d of stored) {
        if (d === found || (wholeFamily && d.family === found.family)) {
          Object.assign(d, { tolerance, chronoMargin });
        }
      }
      if (markRange) found.markRange = markRange;
      return { undoId: "line-1" };
    },
    create: async (d) => {
      if (!isAdmin) return "not_admin";
      if (stored.some((x) => x.name.toLowerCase() === d.name.toLowerCase())) return "exists";
      stored.push({ ...d, markRange: { min: 1, max: 100 } });
      return "created";
    },
    figures: async () =>
      isAdmin
        ? stored.map((d) => ({
            name: d.name,
            events: d.name === "100 m" ? 3 : 0,
            used: d.name !== "Javelot",
            marks:
              d.name === "Javelot"
                ? null
                : { count: d.name === "100 m" ? 40 : 3, lowest: 9.8, highest: 14.2 },
            outThisMonth: { below: 0, above: d.name === "100 m" ? 2 : 0 },
          }))
        : "not_admin",
    remove: async (name) => {
      if (!isAdmin) return "not_admin";
      const index = stored.findIndex((d) => d.name === name);
      if (index < 0) return "unknown";
      if (name !== "Javelot") return "in_use";
      stored.splice(index, 1);
      return "removed";
    },
  };
  return { disciplines, stored };
}

describe("listDisciplines", () => {
  it("lists sprints before throws, by name with numbers in order", async () => {
    const list = await listDisciplines(repository()).execute();

    expect(list.map((d) => d.name)).toEqual(["100 m", "200 m", "Javelot"]);
  });
});

describe("setDisciplineRules", () => {
  const change = { name: "100 m", tolerance: 0.03, chronoMargin: 0.2, wholeFamily: false };
  const rulesOf = (stored: Discipline[]) =>
    stored.map((d) => [d.name, d.tolerance, d.chronoMargin]);

  it("lets the admin set the tolerance and the Chrono margin of one discipline", async () => {
    // given the admin, when they tighten the 100 m
    const { disciplines, stored } = repository();
    const saved = await setDisciplineRules({ disciplines }).execute(change);

    // then only the 100 m changes, and the change can be undone
    expect(rulesOf(stored)).toEqual([
      ["Javelot", 0.5, 0.1],
      ["200 m", 0.05, 0.1],
      ["100 m", 0.03, 0.2],
    ]);
    expect(saved).toEqual({ undoId: "line-1" });
  });

  it("sets the same values for the whole family when asked", async () => {
    const { disciplines, stored } = repository();
    await setDisciplineRules({ disciplines }).execute({ ...change, wholeFamily: true });

    expect(rulesOf(stored)).toEqual([
      ["Javelot", 0.5, 0.1],
      ["200 m", 0.03, 0.2],
      ["100 m", 0.03, 0.2],
    ]);
  });

  it.each([
    [{ tolerance: 0 }, "TOLERANCE_INVALID"],
    [{ chronoMargin: 0 }, "CHRONO_MARGIN_INVALID"],
    [{ name: "Javelot", tolerance: 6 }, "TOLERANCE_INVALID"],
    [{ name: "Javelot", chronoMargin: 6 }, "CHRONO_MARGIN_INVALID"],
    [{ name: "Course en sac" }, "DISCIPLINE_NOT_FOUND"],
    [{ markRange: { min: 14, max: 9 } }, "MARK_RANGE_INVALID"],
    [{ markRange: { min: 0, max: 14 } }, "MARK_RANGE_INVALID"],
  ])("refuses %j with %s and changes nothing", async (wrong, code) => {
    const { disciplines, stored } = repository();
    const before = rulesOf(stored);
    await expect(
      setDisciplineRules({ disciplines }).execute({ ...change, ...wrong }),
    ).rejects.toEqual(new UseCaseError(code as never));
    expect(rulesOf(stored)).toEqual(before);
  });

  it("sets the plausible marks of the discipline alone, even with its family", async () => {
    const { disciplines, stored } = repository();
    const markRange = { min: 9.5, max: 13 };
    await setDisciplineRules({ disciplines }).execute({ ...change, wholeFamily: true, markRange });

    expect(stored.map((d) => [d.name, d.markRange])).toEqual([
      ["Javelot", { min: 9, max: 14 }],
      ["200 m", { min: 9, max: 14 }],
      ["100 m", markRange],
    ]);
  });

  it("refuses a player who is not admin", async () => {
    await expect(setDisciplineRules(repository(false)).execute(change)).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});

describe("createDiscipline", () => {
  const input = {
    name: "  60 m  haies ",
    family: "hurdles",
    unit: "time",
    lowerIsBetter: true,
    tolerance: 0.05,
  };

  it("adds a discipline with a tidy name", async () => {
    // given the admin, when they add the 60 m haies
    const repo = repository();
    await createDiscipline(repo).execute(input);
    // then it is listed with its rules
    expect(repo.stored.find((d) => d.name === "60 m haies")).toMatchObject({
      family: "hurdles",
      unit: "time",
      lowerIsBetter: true,
      tolerance: 0.05,
      chronoMargin: 0.1,
    });
  });

  it.each([
    [{ name: "x" }, "DISCIPLINE_NAME_INVALID"],
    [{ family: "swimming" }, "DISCIPLINE_NAME_INVALID"],
    [{ unit: "kg" }, "DISCIPLINE_NAME_INVALID"],
    [{ tolerance: 0 }, "TOLERANCE_INVALID"],
    [{ name: "100 M" }, "DISCIPLINE_EXISTS"],
  ])("refuses %j with %s", async (change, code) => {
    await expect(createDiscipline(repository()).execute({ ...input, ...change })).rejects.toEqual(
      new UseCaseError(code as never),
    );
  });

  it("refuses a player who is not admin", async () => {
    await expect(createDiscipline(repository(false)).execute(input)).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});

describe("reviewDisciplines", () => {
  it("suggests bounds from enough marks, and says what uses the discipline", async () => {
    const reviews = await reviewDisciplines(repository()).execute();

    expect(reviews.get("100 m")).toEqual({
      events: 3,
      used: true,
      suggested: { range: { min: 9, max: 15 }, count: 40 },
      outThisMonth: { below: 0, above: 2 },
    });
    // Three marks, then none: too few to say anything.
    expect(reviews.get("200 m")).toMatchObject({ suggested: null });
    expect(reviews.get("Javelot")).toMatchObject({ used: false, suggested: null });
  });

  it("refuses a player who is not admin", async () => {
    await expect(reviewDisciplines(repository(false)).execute()).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});

describe("deleteDiscipline", () => {
  it("deletes a discipline never used", async () => {
    const repo = repository();
    await deleteDiscipline(repo).execute({ name: "Javelot" });
    expect(repo.stored.map((d) => d.name)).toEqual(["200 m", "100 m"]);
  });

  it.each([
    [true, "100 m", "DISCIPLINE_IN_USE"],
    [true, "Course en sac", "DISCIPLINE_NOT_FOUND"],
    [false, "Javelot", "NOT_ADMIN"],
  ])("as admin %s, refuses %s with %s", async (isAdmin, name, code) => {
    const repo = repository(isAdmin);
    await expect(deleteDiscipline(repo).execute({ name })).rejects.toEqual(
      new UseCaseError(code as never),
    );
    expect(repo.stored).toHaveLength(3);
  });
});
