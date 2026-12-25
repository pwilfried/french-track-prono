import { describe, expect, it } from "vitest";

import type { PentathlonAnswerType } from "./pentathlon";
import {
  firstUnanswered,
  isPentathlonAnswer,
  missingAnswers,
  PENTATHLON_FAMILIES,
  steppedNumber,
} from "./pentathlon-answer";

const accepts = (answerType: PentathlonAnswerType, answer: string, choices?: string[]) =>
  isPentathlonAnswer({ answerType, choices: choices ?? null }, answer);

describe("isPentathlonAnswer", () => {
  it.each(["0", "6", "999"])("accepts the number %s", (n) => {
    expect(accepts("number", n)).toBe(true);
  });
  it.each(["", "-1", "1000", "06", "6.5", "6 ", "six", "1e2"])("rejects the number « %s »", (n) => {
    expect(accepts("number", n)).toBe(false);
  });
  it("accepts a proposed choice only", () => {
    expect(accepts("choice", "Un seul", ["Aucun", "Un seul"])).toBe(true);
    expect(accepts("choice", "Deux", ["Aucun", "Un seul"])).toBe(false);
    expect(accepts("choice", "Deux")).toBe(false);
  });
  it("accepts a country by its code", () => {
    expect(accepts("country", "KEN")).toBe(true);
    expect(accepts("country", "Kenya")).toBe(false);
  });
  it("accepts an athlete by id", () => {
    expect(accepts("athlete", "7f33a000-0000-0000-0000-000000000001")).toBe(true);
    expect(accepts("athlete", "Tavi")).toBe(false);
  });
  it("accepts each family, or none of them", () => {
    expect(PENTATHLON_FAMILIES).toHaveLength(8);
    expect(PENTATHLON_FAMILIES.every((f) => accepts("family", f))).toBe(true);
    expect(accepts("family", "licorne")).toBe(false);
  });
  it("accepts yes or no", () => {
    expect(accepts("yes_no", "yes")).toBe(true);
    expect(accepts("yes_no", "no")).toBe(true);
    expect(accepts("yes_no", "maybe")).toBe(false);
  });
});

describe("steppedNumber", () => {
  it("starts from zero and stays between 0 and 999", () => {
    expect(steppedNumber(null, 1)).toBe("1");
    expect(steppedNumber("6", -1)).toBe("5");
    expect(steppedNumber("0", -1)).toBe("0");
    expect(steppedNumber("999", 1)).toBe("999");
  });
});

describe("what is left to answer", () => {
  it("counts the empty answers and finds the first, zero being an answer", () => {
    expect(missingAnswers(["0", null, "USA", null, "none"])).toBe(2);
    expect(firstUnanswered(["0", null, "USA", null, "none"])).toBe(1);
    expect(firstUnanswered(["0", "KEN"])).toBeNull();
  });
});
