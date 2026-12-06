import { describe, expect, it } from "vitest";

import {
  SUGGESTION_DAILY_LIMIT,
  checkReply,
  checkSuggestion,
  remainingToday,
  suggestionCounts,
} from "./suggestion";

describe("checkSuggestion", () => {
  it("trims the text and the page", () => {
    expect(
      checkSuggestion({ kind: "idea", text: "  Un mode sombre  ", page: " /manager " }),
    ).toEqual({ kind: "idea", text: "Un mode sombre", page: "/manager" });
  });

  it("keeps no page when it is left empty", () => {
    expect(checkSuggestion({ kind: "bug", text: "Le bouton ne répond pas", page: "  " })).toEqual({
      kind: "bug",
      text: "Le bouton ne répond pas",
      page: null,
    });
  });

  it("refuses a text under 10 characters, spaces aside", () => {
    expect(checkSuggestion({ kind: "idea", text: "   Trop crt   ", page: "" })).toBe("invalid");
    expect(checkSuggestion({ kind: "idea", text: "  Trop court  ", page: "" })).not.toBe("invalid");
  });

  it("accepts 1 000 characters and refuses 1 001, an emoji counting as one", () => {
    expect(checkSuggestion({ kind: "other", text: "🙌".repeat(1000), page: "" })).not.toBe(
      "invalid",
    );
    expect(checkSuggestion({ kind: "other", text: "a".repeat(1001), page: "" })).toBe("invalid");
  });

  it("refuses an unknown kind and a page over 200 characters", () => {
    expect(checkSuggestion({ kind: "rant", text: "Une idée assez longue", page: "" })).toBe(
      "invalid",
    );
    expect(
      checkSuggestion({ kind: "idea", text: "Une idée assez longue", page: "p".repeat(201) }),
    ).toBe("invalid");
  });
});

describe("checkReply", () => {
  it("trims the reply, and an empty one is none", () => {
    expect(checkReply("  C'est fait !  ")).toBe("C'est fait !");
    expect(checkReply("   ")).toBeNull();
  });

  it("refuses a reply over 280 characters", () => {
    expect(checkReply("r".repeat(280))).toBe("r".repeat(280));
    expect(checkReply("r".repeat(281))).toBe("invalid");
  });
});

describe("remainingToday", () => {
  const now = new Date("2026-12-06T22:30:00Z"); // 23 h 30 in Paris

  it("leaves five a day to a player who sent nothing", () => {
    expect(remainingToday([], now)).toBe(SUGGESTION_DAILY_LIMIT);
  });

  it("counts only what was sent on the same Paris day", () => {
    const sent = [
      new Date("2026-12-06T22:10:00Z"), // 23 h 10, today
      new Date("2026-12-05T23:30:00Z"), // 00 h 30 on the 6th, today
      new Date("2026-12-05T22:30:00Z"), // 23 h 30 on the 5th, yesterday
    ];
    expect(remainingToday(sent, now)).toBe(3);
  });

  it("never goes under zero", () => {
    expect(
      remainingToday(
        Array.from({ length: 7 }, () => now),
        now,
      ),
    ).toBe(0);
  });
});

describe("suggestionCounts", () => {
  it("counts the suggestions of each status, every status present", () => {
    expect(
      suggestionCounts([{ status: "received" }, { status: "received" }, { status: "done" }]),
    ).toEqual({ received: 2, studying: 0, planned: 0, done: 1, declined: 0 });
  });
});
