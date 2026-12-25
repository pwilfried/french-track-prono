import { describe, expect, it } from "vitest";

import type { Discipline } from "@/domain/discipline";

import {
  createDiscipline,
  listDisciplines,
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
});

function repository(isAdmin = true) {
  const stored = [
    discipline("Javelot", "throws", 0.5),
    discipline("200 m", "sprint"),
    discipline("100 m", "sprint"),
  ];
  const disciplines: DisciplineRepository = {
    list: async () => stored.map((d) => ({ ...d })),
    saveRules: async ({ name, wholeFamily, tolerance, chronoMargin }) => {
      if (!isAdmin) return "not_admin";
      const found = stored.find((d) => d.name === name);
      if (!found) return "unknown";
      for (const d of stored) {
        if (d === found || (wholeFamily && d.family === found.family)) {
          Object.assign(d, { tolerance, chronoMargin });
        }
      }
      return { undoId: "line-1" };
    },
    create: async (d) => {
      if (!isAdmin) return "not_admin";
      if (stored.some((x) => x.name.toLowerCase() === d.name.toLowerCase())) return "exists";
      stored.push({ ...d });
      return "created";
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
  ])("refuses %j with %s and changes nothing", async (wrong, code) => {
    const { disciplines, stored } = repository();
    const before = rulesOf(stored);
    await expect(
      setDisciplineRules({ disciplines }).execute({ ...change, ...wrong }),
    ).rejects.toEqual(new UseCaseError(code as never));
    expect(rulesOf(stored)).toEqual(before);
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
