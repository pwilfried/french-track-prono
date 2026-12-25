import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { PentathlonQuestion } from "./pentathlon";
import {
  answerPoints,
  checkRightAnswers,
  currentLead,
  proposeAnswers,
  type ChampionshipFinal,
  type Medallist,
} from "./pentathlon-result";

const question = (over: Partial<PentathlonQuestion>): PentathlonQuestion => ({
  label: "Une question ?",
  answerType: "yes_no",
  help: null,
  choices: null,
  points: 1000,
  pointsPerGap: null,
  ...over,
});
const medals = question({
  label: "Combien de médailles pour la France ?",
  answerType: "number",
  pointsPerGap: 200,
});
const country = question({ label: "Quel pays en tête des médailles ?", answerType: "country" });
const star = question({ label: "Qui repart avec le plus de médailles ?", answerType: "athlete" });
const family = question({
  label: "Quelle famille offre sa première médaille à la France ?",
  answerType: "family",
});

describe("answerPoints", () => {
  it("gives every point to a right answer and none to a wrong one", () => {
    expect(answerPoints(country, ["USA"], "USA")).toBe(1000);
    expect(answerPoints(country, ["USA"], "KEN")).toBe(0);
  });
  it("counts every right answer of a tie", () => {
    expect(answerPoints(star, ["a", "b"], "a")).toBe(1000);
    expect(answerPoints(star, ["a", "b"], "b")).toBe(1000);
    expect(answerPoints(star, ["a", "b"], "c")).toBe(0);
  });
  it("takes points off a number for each gap, either way, never below zero", () => {
    expect(answerPoints(medals, ["5"], "5")).toBe(1000);
    expect(answerPoints(medals, ["5"], "6")).toBe(800);
    expect(answerPoints(medals, ["5"], "3")).toBe(600);
    expect(answerPoints(medals, ["5"], "10")).toBe(0);
    expect(answerPoints(medals, ["5"], "999")).toBe(0);
  });
  it("takes nothing off a wrong number when a gap costs nothing", () => {
    expect(answerPoints({ ...medals, pointsPerGap: 0 }, ["5"], "9")).toBe(1000);
  });
  it("always stays between zero and the points of the question", () => {
    const whole = fc.integer({ min: 0, max: 999 });
    fc.assert(
      fc.property(whole, whole, fc.integer({ min: 1, max: 10000 }), whole, (right, given, p, g) => {
        const points = answerPoints(
          { answerType: "number", points: p, pointsPerGap: Math.min(g, p) },
          [String(right)],
          String(given),
        );
        return Number.isInteger(points) && points >= 0 && points <= p;
      }),
    );
  });
});

describe("checkRightAnswers", () => {
  it("keeps each right answer once", () => {
    expect(checkRightAnswers(country, ["USA", "KEN", "USA"])).toEqual(["USA", "KEN"]);
  });
  it("refuses no answer, one that does not fit, and two numbers", () => {
    expect(checkRightAnswers(country, [])).toBeNull();
    expect(checkRightAnswers(country, ["USA", "Kenya"])).toBeNull();
    expect(checkRightAnswers(medals, ["5", "6"])).toBeNull();
    expect(checkRightAnswers(medals, ["-1"])).toBeNull();
  });
  it("refuses both yes and no", () => {
    expect(checkRightAnswers(question({}), ["yes", "no"])).toBeNull();
  });
});

const who = (athleteId: string, countryCode: string, rank: number, team = false): Medallist => ({
  athleteId,
  name: athleteId,
  countryCode,
  rank,
  team,
});
const final = (
  family: ChampionshipFinal["family"],
  day: number,
  medallists: Medallist[],
): ChampionshipFinal => ({ family, startsAt: `2027-09-${10 + day}T18:00:00.000Z`, medallists });

const FINALS: ChampionshipFinal[] = [
  final("sprint", 1, [who("tavi", "JAM", 1), who("dana", "USA", 2), who("kim", "USA", 3)]),
  final("hurdles", 2, [who("dana", "USA", 1), who("elea", "FRA", 2), who("tavi", "JAM", 3)]),
  final("relay", 3, [who("FRA 4x100", "FRA", 1, true), who("JAM 4x100", "JAM", 2, true)]),
];

describe("proposeAnswers", () => {
  it("reads the four answers the results can give, relays counted for the countries only", () => {
    expect(proposeAnswers(medals, FINALS)).toEqual({ answers: ["2"] });
    // One gold each: USA has 1 silver and 1 bronze, JAM the same, FRA one silver only.
    expect(proposeAnswers(country, FINALS)).toEqual({ answers: ["JAM", "USA"] });
    expect(proposeAnswers(star, FINALS)).toEqual({ answers: ["dana", "tavi"] });
    expect(proposeAnswers(family, FINALS)).toEqual({ answers: ["impala"] });
  });
  it("ranks the countries on gold first, then silver, then bronze", () => {
    const finals = [
      final("sprint", 1, [who("a", "KEN", 1), who("b", "USA", 2), who("c", "USA", 3)]),
      final("long", 2, [who("d", "ETH", 1), who("e", "KEN", 2), who("f", "USA", 3)]),
    ];
    expect(proposeAnswers(country, finals)).toEqual({ answers: ["KEN"] });
  });
  it("waits for the result of every final", () => {
    const running = [...FINALS, final("throws", 4, [])];
    expect(proposeAnswers(medals, running)).toEqual({ waiting: 1 });
    expect(proposeAnswers(country, running)).toEqual({ waiting: 1 });
    expect(proposeAnswers(star, running)).toEqual({ waiting: 1 });
  });
  it("knows the first French medal before the end, once every earlier final has its result", () => {
    expect(proposeAnswers(family, [...FINALS, final("throws", 4, [])])).toEqual({
      answers: ["impala"],
    });
    expect(proposeAnswers(family, [final("throws", 1, []), ...FINALS])).toEqual({ waiting: 1 });
  });
  it("proposes no family when France has no medal, both when two come at the same time", () => {
    expect(proposeAnswers(family, FINALS.slice(0, 1))).toEqual({ answers: ["none"] });
    expect(
      proposeAnswers(family, [
        final("throws", 1, [who("x", "FRA", 3)]),
        final("sprint", 1, [who("y", "FRA", 2)]),
      ]),
    ).toEqual({ answers: ["ours", "guepard"] });
  });
  it("leaves the first medal to the admin when a relay won it: a relay has no family", () => {
    expect(proposeAnswers(family, FINALS.slice(2))).toBeNull();
  });
  it("proposes nothing for a question it does not know", () => {
    expect(proposeAnswers(question({}), FINALS)).toBeNull();
    expect(
      proposeAnswers(question({ answerType: "choice", choices: ["Aucun", "Un seul"] }), FINALS),
    ).toBeNull();
    expect(
      proposeAnswers({ ...medals, label: "Combien de disqualifiés au 100 m ?" }, FINALS),
    ).toBeNull();
    expect(
      proposeAnswers({ ...medals, label: "Combien de médailles d'or pour la France ?" }, FINALS),
    ).toBeNull();
    expect(proposeAnswers({ ...star, label: "Qui bat un record du monde ?" }, FINALS)).toBeNull();
  });
  it("proposes nothing without any final", () => {
    expect(proposeAnswers(medals, [])).toBeNull();
  });
});

describe("currentLead (#2341)", () => {
  const running = [...FINALS, final("throws", 4, [])];

  it("says who is in front before the last final, and how many finals are left", () => {
    expect(currentLead(medals, running)).toEqual({ answers: ["2"], waiting: 1 });
    expect(currentLead(country, running)).toEqual({ answers: ["JAM", "USA"], waiting: 1 });
    expect(currentLead(star, running)).toEqual({ answers: ["dana", "tavi"], waiting: 1 });
  });
  it("has nobody in front before a first medal", () => {
    const start = [final("sprint", 1, [])];
    expect(currentLead(medals, start)).toEqual({ answers: ["0"], waiting: 1 });
    expect(currentLead(country, start)).toEqual({ answers: [], waiting: 1 });
    expect(currentLead(star, start)).toEqual({ answers: [], waiting: 1 });
    expect(currentLead(family, start)).toEqual({ answers: [], waiting: 1 });
  });
  it("knows nothing of a question the results do not answer", () => {
    expect(currentLead(question({ label: "Un record du monde ?" }), running)).toBeNull();
  });
});
