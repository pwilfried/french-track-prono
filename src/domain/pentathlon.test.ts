import { describe, expect, it } from "vitest";

import {
  checkPentathlon,
  defaultPentathlon,
  pentathlonState,
  pentathlonTotal,
  type PentathlonDraft,
} from "./pentathlon";

const texts = {
  questions: [
    { label: "Combien de médailles pour la France ?", help: "Or, argent et bronze." },
    { label: "Quel pays en tête des médailles ?" },
    { label: "Combien de records du monde ?" },
    { label: "Qui repart avec le plus de médailles ?" },
    { label: "Quelle famille offre sa première médaille à la France ?" },
  ],
  recordChoices: ["Aucun", "Un seul", "Deux", "Trois ou plus"],
};

const proposed = (): PentathlonDraft => defaultPentathlon("2027-09-11", texts);

describe("defaultPentathlon", () => {
  it("proposes five questions worth 1 000 points each, opening a month before the start", () => {
    const draft = proposed();
    expect(draft.opensOn).toBe("2027-08-11");
    expect(draft.questions.map((q) => q.answerType)).toEqual([
      "number",
      "country",
      "choice",
      "athlete",
      "family",
    ]);
    expect(draft.questions[0]).toMatchObject({ points: 1000, pointsPerGap: 200 });
    expect(draft.questions[2]?.choices).toEqual(["Aucun", "Un seul", "Deux", "Trois ou plus"]);
    expect(pentathlonTotal(draft.questions)).toBe(5000);
  });

  it("opens on the last day of the month before when that month is shorter", () => {
    expect(defaultPentathlon("2027-03-31", texts).opensOn).toBe("2027-02-28");
  });
});

describe("checkPentathlon", () => {
  it("accepts the proposed questions, trimmed, with no choice nor gap where they do not apply", () => {
    const draft = proposed();
    draft.questions[1] = {
      ...draft.questions[1]!,
      label: "  Quel pays ?  ",
      help: " ",
      choices: ["A", "B"],
      pointsPerGap: 100,
    };
    const checked = checkPentathlon(draft);
    expect(checked).not.toHaveProperty("error");
    if ("error" in checked) return;
    expect(checked.questions[1]).toMatchObject({
      label: "Quel pays ?",
      help: null,
      choices: null,
      pointsPerGap: null,
    });
  });

  it("refuses anything but five questions", () => {
    const draft = proposed();
    expect(checkPentathlon({ ...draft, questions: draft.questions.slice(0, 4) })).toEqual({
      error: "PENTATHLON_INCOMPLETE",
    });
  });

  it("refuses an empty question or one too long, naming the question", () => {
    const draft = proposed();
    draft.questions[3] = { ...draft.questions[3]!, label: " " };
    expect(checkPentathlon(draft)).toEqual({ error: "PENTATHLON_TEXT_INVALID", position: 4 });
    draft.questions[3] = { ...draft.questions[3]!, label: "x".repeat(201) };
    expect(checkPentathlon(draft)).toEqual({ error: "PENTATHLON_TEXT_INVALID", position: 4 });
  });

  it("refuses fewer than 2 or more than 8 choices, an empty one or the same twice", () => {
    for (const choices of [
      ["Seul"],
      ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
      ["Deux", "deux "],
      ["Oui", "x".repeat(61)],
    ]) {
      const draft = proposed();
      draft.questions[2] = { ...draft.questions[2]!, choices };
      expect(checkPentathlon(draft)).toEqual({ error: "PENTATHLON_CHOICES_INVALID", position: 3 });
    }
  });

  it("drops the blank choices before counting them", () => {
    const draft = proposed();
    draft.questions[2] = { ...draft.questions[2]!, choices: ["Oui", " ", "Non"] };
    const checked = checkPentathlon(draft);
    expect("error" in checked ? checked : checked.questions[2]?.choices).toEqual(["Oui", "Non"]);
  });

  it("refuses points that are not a whole number between 1 and 10 000", () => {
    for (const points of [0, -5, 10001, 2.5, Number.NaN]) {
      const draft = proposed();
      draft.questions[4] = { ...draft.questions[4]!, points };
      expect(checkPentathlon(draft)).toEqual({ error: "PENTATHLON_POINTS_INVALID", position: 5 });
    }
  });

  it("refuses points per gap below zero or above the points", () => {
    for (const pointsPerGap of [-1, 1001, null]) {
      const draft = proposed();
      draft.questions[0] = { ...draft.questions[0]!, pointsPerGap };
      expect(checkPentathlon(draft)).toEqual({ error: "PENTATHLON_POINTS_INVALID", position: 1 });
    }
  });

  it("refuses an opening day that is not a date", () => {
    for (const opensOn of ["11/08/2027", "2027-13-01", "2027-02-30", ""]) {
      expect(checkPentathlon({ ...proposed(), opensOn })).toEqual({
        error: "PENTATHLON_OPENING_INVALID",
      });
    }
  });
});

describe("pentathlonState", () => {
  it("reads to create, draft or published", () => {
    expect(pentathlonState(null)).toBe("new");
    expect(pentathlonState({ publishedAt: null })).toBe("draft");
    expect(pentathlonState({ publishedAt: "2027-08-01T10:00:00Z" })).toBe("published");
  });
});
