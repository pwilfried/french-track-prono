import { describe, expect, it } from "vitest";

import { OTHER_ATHLETE } from "@/domain/podium-draft";

import { UseCaseError } from "./errors";
import {
  getMyPrediction,
  savePrediction,
  type Prediction,
  type PredictionRepository,
  type SaveOutcome,
} from "./save-prediction";

function repository(outcome: SaveOutcome = "saved") {
  const saved: Prediction[] = [];
  const repo: PredictionRepository = {
    async find(userId, eventId) {
      return saved.find((p) => p.userId === userId && p.eventId === eventId) ?? null;
    },
    async listGaps() {
      return [];
    },
    async listForCompetition(userId) {
      return saved.filter((p) => p.userId === userId);
    },
    async save(prediction) {
      if (outcome === "saved") saved.push(prediction);
      return outcome;
    },
  };
  return { repo, saved };
}

const input = {
  userId: "u1",
  eventId: "e1",
  first: "a1",
  second: "a2",
  third: "a3",
};

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
}

describe("SavePrediction", () => {
  it("saves a valid podium and returns it", async () => {
    const { repo, saved } = repository();

    const prediction = await savePrediction({ predictions: repo }).execute(input);

    expect(prediction).toEqual({
      userId: "u1",
      eventId: "e1",
      podium: { first: "a1", second: "a2", third: "a3" },
    });
    expect(saved).toEqual([prediction]);
  });

  it("saves the marks typed for the athletes, in the unit of the discipline", async () => {
    const { repo, saved } = repository();

    await savePrediction({ predictions: repo }).execute({
      ...input,
      marks: { first: "10,85", second: "", third: "1:01.20" },
      markUnit: "time",
      markRange: { min: 9, max: 62 },
    });

    expect(saved[0]?.marks).toEqual({ first: 10.85, second: null, third: 61.2 });
  });

  it("saves no marks when none is typed", async () => {
    const { repo, saved } = repository();

    await savePrediction({ predictions: repo }).execute({
      ...input,
      marks: { first: "", second: " ", third: "" },
      markUnit: "time",
      markRange: { min: 9, max: 14 },
    });

    expect(saved[0]).not.toHaveProperty("marks");
  });

  it.each([
    ["a mark that is not one", { first: "dix", second: "", third: "" }, "time"],
    ["a mark for « autre athlète »", { first: "", second: "10.90", third: "" }, "time"],
    ["a mark without a known unit", { first: "10.85", second: "", third: "" }, undefined],
  ] as const)("refuses %s with MARK_INVALID, saving nothing", async (_, marks, markUnit) => {
    const { repo, saved } = repository();

    expect(
      await codeOf(
        savePrediction({ predictions: repo }).execute({
          ...input,
          second: OTHER_ATHLETE,
          marks,
          markUnit,
          markRange: { min: 9, max: 14 },
        }),
      ),
    ).toBe("MARK_INVALID");
    expect(saved).toEqual([]);
  });

  it("refuses a 300-digit triple jump mark with MARK_OUT_OF_RANGE, saving nothing", async () => {
    const { repo, saved } = repository();

    expect(
      await codeOf(
        savePrediction({ predictions: repo }).execute({
          ...input,
          marks: { first: "15.10", second: `8${"0".repeat(297)}989`, third: "" },
          markUnit: "distance",
          markRange: { min: 5, max: 20 },
        }),
      ),
    ).toBe("MARK_OUT_OF_RANGE");
    expect(saved).toEqual([]);
  });

  it("refuses a mark the database finds out of range with MARK_OUT_OF_RANGE", async () => {
    const { repo } = repository("mark_out_of_range");

    expect(
      await codeOf(
        savePrediction({ predictions: repo }).execute({
          ...input,
          marks: { first: "10.85", second: "", third: "" },
          markUnit: "time",
          markRange: { min: 9, max: 14 },
        }),
      ),
    ).toBe("MARK_OUT_OF_RANGE");
  });

  it("saves a plausible triple jump mark", async () => {
    const { repo, saved } = repository();

    await savePrediction({ predictions: repo }).execute({
      ...input,
      marks: { first: "15,10", second: "", third: "" },
      markUnit: "distance",
      markRange: { min: 5, max: 20 },
    });

    expect(saved[0]?.marks).toEqual({ first: 15.1, second: null, third: null });
  });

  it("saves a 1500 m mark written the French way, read in minutes (#935)", async () => {
    const { repo, saved } = repository();

    await savePrediction({ predictions: repo }).execute({
      ...input,
      marks: { first: "4,02", second: "3'58\"50", third: "" },
      markUnit: "time",
      markRange: { min: 200, max: 330 },
    });

    expect(saved[0]?.marks).toEqual({ first: 242, second: 238.5, third: null });
  });

  it("refuses a 1500 m in 2 minutes with MARK_OUT_OF_RANGE, saving nothing (#935)", async () => {
    const { repo, saved } = repository();

    expect(
      await codeOf(
        savePrediction({ predictions: repo }).execute({
          ...input,
          marks: { first: "2:00.00", second: "", third: "" },
          markUnit: "time",
          markRange: { min: 200, max: 330 },
        }),
      ),
    ).toBe("MARK_OUT_OF_RANGE");
    expect(saved).toEqual([]);
  });

  describe("with a mark saved before the discipline got new bounds (#2552)", () => {
    const newBounds = { markUnit: "time", markRange: { min: 9, max: 13 } } as const;
    async function savedBefore() {
      const { repo, saved } = repository();
      await savePrediction({ predictions: repo }).execute({
        ...input,
        marks: { first: "14.00", second: "", third: "" },
        markUnit: "time",
        markRange: { min: 9, max: 14 },
      });
      return { repo, saved };
    }

    it("saves another podium, the mark following its athlete", async () => {
      const { repo, saved } = await savedBefore();

      await savePrediction({ predictions: repo }).execute({
        ...input,
        first: "a4",
        second: "a1",
        marks: { first: "", second: "14.00", third: "" },
        ...newBounds,
      });

      expect(saved[1]).toMatchObject({
        podium: { first: "a4", second: "a1", third: "a3" },
        marks: { first: null, second: 14, third: null },
      });
    });

    it.each([
      ["a changed mark", { first: "14.10", second: "", third: "" }],
      ["the same mark for another athlete", { first: "14.00", second: "14.00", third: "" }],
    ])("refuses %s with MARK_OUT_OF_RANGE, saving nothing", async (_, marks) => {
      const { repo, saved } = await savedBefore();

      expect(
        await codeOf(
          savePrediction({ predictions: repo }).execute({ ...input, marks, ...newBounds }),
        ),
      ).toBe("MARK_OUT_OF_RANGE");
      expect(saved).toHaveLength(1);
    });
  });

  it("saves a podium with « autre athlète » on one place", async () => {
    const { repo, saved } = repository();

    await savePrediction({ predictions: repo }).execute({ ...input, second: OTHER_ATHLETE });

    expect(saved[0]?.podium.second).toBe(OTHER_ATHLETE);
  });

  it.each([
    ["the same athlete twice", { second: "a1" }],
    ["an empty step", { third: "" }],
  ])("refuses a podium with %s without calling the repository", async (_, change) => {
    const { repo, saved } = repository();

    expect(
      await codeOf(savePrediction({ predictions: repo }).execute({ ...input, ...change })),
    ).toBe("PODIUM_INVALID");
    expect(saved).toEqual([]);
  });

  it.each([
    ["locked", "PREDICTION_LOCKED"],
    ["athlete_not_in_event", "ATHLETE_NOT_IN_EVENT"],
    ["athlete_not_proposed", "ATHLETE_NOT_PROPOSED"],
  ] as const)("turns the repository outcome %s into the code %s", async (outcome, code) => {
    const { repo } = repository(outcome);

    expect(await codeOf(savePrediction({ predictions: repo }).execute(input))).toBe(code);
  });
});

describe("GetMyPrediction", () => {
  it("returns the saved prediction of the player for the event", async () => {
    const { repo } = repository();
    const saved = await savePrediction({ predictions: repo }).execute(input);

    expect(
      await getMyPrediction({ predictions: repo }).execute({ userId: "u1", eventId: "e1" }),
    ).toEqual(saved);
  });

  it("returns null when the player has not predicted this event", async () => {
    const { repo } = repository();

    expect(
      await getMyPrediction({ predictions: repo }).execute({ userId: "u1", eventId: "e2" }),
    ).toBeNull();
  });
});
