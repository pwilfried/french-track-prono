import { describe, expect, it } from "vitest";

import type { PentathlonQuestion } from "@/domain/pentathlon";

import {
  getPentathlonAnswers,
  rankPentathlon,
  validatePentathlonAnswer,
  type PentathlonAnswerSheet,
  type PentathlonAnswersRepository,
} from "./pentathlon-answers";

const question = (
  id: string,
  over: Partial<PentathlonQuestion>,
  given: string[],
): PentathlonAnswerSheet["questions"][number] => ({
  id,
  label: "Une question ?",
  answerType: "yes_no",
  help: null,
  choices: null,
  points: 1000,
  pointsPerGap: null,
  rightAnswers: null,
  given,
  ...over,
});

const LOCK = "2027-09-11T08:00:00.000Z";
const during = new Date("2027-09-19T20:00:00Z");

// Application tests do not import the infra layer: a few lines of fake are enough here.
function championship() {
  const sheet: PentathlonAnswerSheet = {
    lockAt: LOCK,
    rankedAt: null,
    players: 3,
    questions: [
      question(
        "medals",
        {
          label: "Combien de médailles pour la France ?",
          answerType: "number",
          pointsPerGap: 200,
        },
        ["1", "3", "9"],
      ),
      question("star", { label: "Qui a le plus de médailles ?", answerType: "athlete" }, ["tavi"]),
      question("record", {}, []),
    ],
    athletes: [],
    finals: [
      {
        family: "sprint",
        startsAt: LOCK,
        medallists: [
          { athleteId: "tavi", name: "Tavi Démo", countryCode: "JAM", rank: 1, team: false },
          { athleteId: "elea", name: "Éléa Démo", countryCode: "FRA", rank: 2, team: false },
        ],
      },
    ],
  };
  const points = new Map<string, Record<string, number>>();
  const ranked: string[] = [];
  const answers: PentathlonAnswersRepository = {
    find: async (slug) => (slug === "mondiaux" ? structuredClone(sheet) : null),
    async validate(questionId, rightAnswers, given) {
      sheet.questions.find((q) => q.id === questionId)!.rightAnswers = rightAnswers;
      points.set(questionId, given);
    },
    async rank(slug) {
      ranked.push(slug);
    },
  };
  return { answers, sheet, points, ranked };
}

describe("the right answers of the pentathlon", () => {
  it("proposes what the results say and leaves the rest to the admin", async () => {
    // given a championship whose results are all entered
    const { answers } = championship();
    // when the admin opens the answers
    const page = await getPentathlonAnswers({ answers }).execute({
      competitionSlug: "mondiaux",
      now: during,
    });
    // then the known answers are proposed, a tie with every athlete, the names at hand
    expect(page?.locked).toBe(true);
    expect(page?.toValidate).toBe(3);
    expect(page?.questions.map((q) => q.proposed)).toEqual([
      { answers: ["1"] },
      { answers: ["elea", "tavi"] },
      null,
    ]);
    expect(page?.people.elea).toEqual({ name: "Éléa Démo", countryCode: "FRA" });
  });

  it("gives nothing while no pentathlon is published, and says when it is still open", async () => {
    const { answers } = championship();
    const read = (competitionSlug: string, now: Date) =>
      getPentathlonAnswers({ answers }).execute({ competitionSlug, now });
    expect(await read("meeting", during)).toBeNull();
    expect((await read("mondiaux", new Date("2027-09-10T08:00:00Z")))?.locked).toBe(false);
  });

  it("gives each answer its points when the admin validates, and new ones on a correction", async () => {
    // given three players who said 1, 3 and 9 medals
    const { answers, points } = championship();
    const validate = (value: string) =>
      validatePentathlonAnswer({ answers }).execute({
        competitionSlug: "mondiaux",
        questionId: "medals",
        answers: [value],
      });
    // when the admin validates 1, then corrects to 3
    await validate("1");
    expect(points.get("medals")).toEqual({ "1": 1000, "3": 600, "9": 0 });
    await validate("3");
    // then the points follow the correction
    expect(points.get("medals")).toEqual({ "1": 600, "3": 1000, "9": 0 });
  });

  it("tells whether a correction moves a final ranking already computed (#2341)", async () => {
    const { answers, sheet } = championship();
    const correct = () =>
      validatePentathlonAnswer({ answers }).execute({
        competitionSlug: "mondiaux",
        questionId: "medals",
        answers: ["3"],
      });
    expect(await correct()).toEqual({ ranked: false });
    sheet.rankedAt = "2027-09-19T20:00:00.000Z";
    expect(await correct()).toEqual({ ranked: true });
  });

  it("refuses an answer that does not fit, or an unknown question", async () => {
    const { answers, points } = championship();
    const validate = (questionId: string, values: string[]) =>
      validatePentathlonAnswer({ answers }).execute({
        competitionSlug: "mondiaux",
        questionId,
        answers: values,
      });
    await expect(validate("medals", ["beaucoup"])).rejects.toMatchObject({
      code: "PENTATHLON_RIGHT_ANSWER_INVALID",
    });
    await expect(validate("record", [])).rejects.toMatchObject({
      code: "PENTATHLON_RIGHT_ANSWER_INVALID",
    });
    await expect(validate("inconnue", ["1"])).rejects.toMatchObject({
      code: "PENTATHLON_NOT_FOUND",
    });
    expect(points.size).toBe(0);
  });

  it("computes the final ranking once every answer is validated, the same points when run again", async () => {
    // given a question still without its right answer
    const { answers, sheet, points, ranked } = championship();
    const rank = () => rankPentathlon({ answers }).execute({ competitionSlug: "mondiaux" });
    sheet.questions[0]!.rightAnswers = ["1"];
    sheet.questions[2]!.rightAnswers = ["no"];
    await expect(rank()).rejects.toMatchObject({ code: "PENTATHLON_ANSWERS_MISSING" });
    expect(ranked).toEqual([]);
    // when the last one is validated and the ranking computed twice
    sheet.questions[1]!.rightAnswers = ["tavi"];
    await rank();
    const first = structuredClone([...points]);
    await rank();
    // then the points of every question are the same
    expect([...points]).toEqual(first);
    expect(points.get("star")).toEqual({ tavi: 1000 });
    expect(ranked).toEqual(["mondiaux", "mondiaux"]);
  });
});
