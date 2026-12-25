import { describe, expect, it } from "vitest";

import {
  answerPentathlon,
  getMyPentathlon,
  getPentathlonRankingPage,
  searchPentathlonAthletes,
  type AnsweredQuestion,
  type MyPentathlon,
  type PentathlonRepository,
} from "./pentathlon";

const lockAt = "2027-09-11T00:05:00.000Z";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fake(open = true, over: Partial<MyPentathlon> = {}) {
  const answers: [string, string][] = [];
  const searches: { query: string; countryCodes: string[] }[] = [];
  const pentathlons: PentathlonRepository = {
    find: async () =>
      open ? { lockAt, rankedAt: null, questions: [], athletes: [], finals: [], ...over } : null,
    answer: async (id, answer) => void answers.push([id, answer]),
    athletes: async (_, query, countryCodes) => {
      searches.push({ query, countryCodes });
      return [];
    },
    ranking: async () => ({ players: 0, lines: [] }),
  };
  return { pentathlons, answers, searches };
}

describe("getMyPentathlon", () => {
  const read = (now: string, open = true) =>
    getMyPentathlon(fake(open)).execute({ competitionSlug: "mondiaux", now: new Date(now) });

  it("is locked from the very start of the first event", async () => {
    expect((await read("2027-09-11T00:04:59.000Z"))?.locked).toBe(false);
    expect((await read(lockAt))?.locked).toBe(true);
  });

  it("is nothing while it is not open", async () => {
    expect(await read(lockAt, false)).toBeNull();
  });
});

describe("getMyPentathlon, once locked (#2341)", () => {
  const medals: AnsweredQuestion = {
    id: "q1",
    label: "Combien de médailles pour la France ?",
    answerType: "number",
    help: null,
    choices: null,
    points: 1000,
    pointsPerGap: 200,
    answer: "6",
    athlete: null,
    rightAnswers: null,
    awarded: null,
  };
  const elea = { athleteId: "a1", name: "Éléa Démo", countryCode: "FRA" };
  const read = async (question: AnsweredQuestion, now = lockAt) =>
    (await getMyPentathlon(
      fake(true, {
        questions: [question],
        athletes: [{ athleteId: "a2", name: "Tavi Démo", countryCode: "JAM" }],
        finals: [
          { family: "sprint", startsAt: lockAt, medallists: [{ ...elea, rank: 1, team: false }] },
          { family: "throws", startsAt: lockAt, medallists: [] },
        ],
      }),
    ).execute({ competitionSlug: "mondiaux", now: new Date(now) }))!;

  it("says where a running question stands, and names the athletes", async () => {
    const mine = await read(medals);
    expect(mine.questions[0]?.lead).toEqual(["1"]);
    expect(mine.people).toEqual({
      a1: { name: "Éléa Démo", countryCode: "FRA" },
      a2: { name: "Tavi Démo", countryCode: "JAM" },
    });
  });

  it("leaves only the right answer once validated", async () => {
    const validated = { ...medals, rightAnswers: ["5"], awarded: 800 };
    expect((await read(validated)).questions[0]).toMatchObject({ lead: null, awarded: 800 });
  });

  it("says nothing before the lock, nor of a question the results do not answer", async () => {
    expect((await read(medals, "2027-09-10T00:00:00.000Z")).questions[0]?.lead).toBeNull();
    const record = { ...medals, label: "Combien de records du monde ?" };
    expect((await read(record)).questions[0]?.lead).toBeNull();
  });
});

describe("getPentathlonRankingPage (#2341)", () => {
  it("reads 50 players at a time, and the last page past the end", async () => {
    const asked: { offset: number; limit: number }[] = [];
    const pentathlons: PentathlonRepository = {
      ...fake().pentathlons,
      ranking: async (_, range) => {
        asked.push(range);
        return { players: 60, lines: [] };
      },
    };
    const read = (page: number) =>
      getPentathlonRankingPage({ pentathlons }).execute({ competitionSlug: "mondiaux", page });
    expect(await read(9)).toMatchObject({ page: 2, pages: 2, players: 60 });
    expect(asked.at(-1)).toEqual({ offset: 50, limit: 50 });
    expect(await read(Number.NaN)).toMatchObject({ page: 1 });
  });
});

describe("answerPentathlon", () => {
  it("saves one answer", async () => {
    const ports = fake();
    await answerPentathlon(ports).execute({ questionId: "q1", answer: "0" });
    expect(ports.answers).toEqual([["q1", "0"]]);
  });

  it("refuses an empty answer", async () => {
    const ports = fake();
    await expect(
      answerPentathlon(ports).execute({ questionId: "q1", answer: "" }),
    ).rejects.toMatchObject({ code: "PENTATHLON_ANSWER_INVALID" });
    expect(ports.answers).toEqual([]);
  });
});

describe("searchPentathlonAthletes", () => {
  it("also looks for the athletes of a country typed in French", async () => {
    const ports = fake();
    await searchPentathlonAthletes(ports).execute({
      competitionSlug: "mondiaux",
      query: " Jamaïque ",
    });
    expect(ports.searches).toEqual([{ query: "Jamaïque", countryCodes: ["JAM"] }]);
  });

  it("cuts a search longer than the database accepts", async () => {
    const ports = fake();
    await searchPentathlonAthletes(ports).execute({
      competitionSlug: "mondiaux",
      query: "a".repeat(60),
    });
    expect(ports.searches[0]?.query).toHaveLength(40);
  });
});
