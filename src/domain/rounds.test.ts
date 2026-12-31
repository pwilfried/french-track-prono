import { describe, expect, it } from "vitest";

import {
  awaitsRounds,
  canPredictRound,
  compareRounds,
  nextRounds,
  numberRounds,
  roundsBefore,
  type Lap,
  type Round,
} from "./rounds";

const lap = (id: string, round: Round, parentId: string | null = null, race = "100 m"): Lap => ({
  id,
  round,
  parentId,
  competitionId: "c",
  discipline: race,
  gender: "F",
});

describe("canPredictRound", () => {
  it("lets players predict a final once every previous round is finished", () => {
    expect(canPredictRound("final", [])).toBe(true);
    expect(canPredictRound("final", [{ status: "finished" }, { status: "finished" }])).toBe(true);
  });

  it("waits while a semi-final is not finished", () => {
    expect(canPredictRound("final", [{ status: "finished" }, { status: "live" }])).toBe(false);
    expect(canPredictRound("final", [{ status: "upcoming" }])).toBe(false);
  });

  it("never opens predictions on a heat, a quarter or a semi-final", () => {
    expect(canPredictRound("series", [])).toBe(false);
    expect(canPredictRound("quarter", [])).toBe(false);
    expect(canPredictRound("semi", [])).toBe(false);
  });
});

describe("compareRounds", () => {
  it("orders heats, quarters, semi-finals, then the final", () => {
    expect(["final", "semi", "series", "quarter"].sort(compareRounds)).toEqual([
      "series",
      "quarter",
      "semi",
      "final",
    ]);
  });
});

describe("roundsBefore", () => {
  const before = (event: Lap, all: Lap[]) =>
    roundsBefore(event, all).map((r) => [r.id, r.direct] as const);

  it("goes back from round to round, and tells those that lead straight to the event", () => {
    const final = lap("f", "final");
    const all = [final, lap("s1", "semi", "f"), lap("s2", "semi", "f"), lap("h1", "series", "s1")];

    expect(before(final, all)).toEqual([
      ["s1", true],
      ["s2", true],
      ["h1", false],
    ]);
    expect(before(all[1]!, all)).toEqual([["h1", true]]);
  });

  it("makes a final wait for a round of its race that leads nowhere yet, not a semi-final", () => {
    const final = lap("f", "final");
    const semi = lap("s1", "semi", "f");
    const all = [final, semi, lap("s2", "semi", "f"), lap("h1", "series")];

    expect(before(final, all)).toContainEqual(["h1", false]);
    expect(before(semi, all)).toEqual([]);
  });

  it("leaves out another race, and the rounds of another final", () => {
    const final = lap("f", "final");
    const all = [
      final,
      lap("b", "final"),
      lap("s", "semi", "b"),
      lap("h", "series", "s"),
      lap("x", "series", null, "200 m"),
    ];

    expect(before(final, all)).toEqual([]);
  });
});

describe("awaitsRounds", () => {
  const run = (l: Lap, status: "upcoming" | "finished") => ({ ...l, status });
  const final = run(lap("f", "final"), "upcoming");
  const semi = lap("s", "semi", "f");
  const heat = lap("h", "series");

  it("holds a final until the last round before it is finished, linked or not", () => {
    expect(awaitsRounds(final, [final, run(semi, "finished"), run(heat, "upcoming")])).toBe(true);
    expect(awaitsRounds(final, [final, run(semi, "finished"), run(heat, "finished")])).toBe(false);
  });

  it("never holds a final without rounds, nor a round itself", () => {
    expect(awaitsRounds(final, [final])).toBe(false);
    expect(awaitsRounds(run(semi, "upcoming"), [final, run(semi, "upcoming")])).toBe(false);
  });
});

describe("nextRounds", () => {
  it("offers the nearest later rounds of the race", () => {
    const heat = lap("h", "series");
    const semis = [lap("s1", "semi"), lap("s2", "semi")];
    const all = [heat, ...semis, lap("f", "final"), lap("x", "quarter", null, "200 m")];

    expect(nextRounds(heat, all).map((r) => r.id)).toEqual(["s1", "s2"]);
    expect(nextRounds(semis[0]!, all).map((r) => r.id)).toEqual(["f"]);
    expect(nextRounds(all[3]!, all)).toEqual([]);
  });
});

describe("numberRounds", () => {
  it("counts each kind of round on its own", () => {
    const rounds: { round: Round }[] = [
      { round: "series" },
      { round: "series" },
      { round: "semi" },
    ];
    expect(numberRounds(rounds).map((r) => r.number)).toEqual([1, 2, 1]);
  });
});
