import { describe, expect, it } from "vitest";

import {
  answerPentathlon,
  getMyPentathlon,
  searchPentathlonAthletes,
  type PentathlonRepository,
} from "./pentathlon";

const lockAt = "2027-09-11T00:05:00.000Z";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fake(open = true) {
  const answers: [string, string][] = [];
  const searches: { query: string; countryCodes: string[] }[] = [];
  const pentathlons: PentathlonRepository = {
    find: async () => (open ? { lockAt, questions: [] } : null),
    answer: async (id, answer) => void answers.push([id, answer]),
    athletes: async (_, query, countryCodes) => {
      searches.push({ query, countryCodes });
      return [];
    },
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
