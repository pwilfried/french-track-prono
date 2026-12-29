import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  publicLeaguesNotice,
  countsSinceEntry,
  countsForMember,
  isOpenToLeagues,
  INVITE_ALPHABET,
  INVITE_LENGTH,
  LEAGUE_MAX_MEMBERS,
  PUBLIC_LEAGUE_MAX_MEMBERS,
  formatInviteCode,
  leagueAddChoice,
  leagueCapacity,
  normalizeInviteCode,
  validateLeagueName,
} from "./league";

const validCode = fc
  .array(fc.constantFrom(...INVITE_ALPHABET), {
    minLength: INVITE_LENGTH,
    maxLength: INVITE_LENGTH,
  })
  .map((chars) => chars.join(""));

describe("normalizeInviteCode", () => {
  it("accepts a code typed in lower case with spaces and dashes", () => {
    expect(normalizeInviteCode(" k7m-2qx ")).toBe("K7M2QX");
  });

  it.each([
    ["K7M2Q"],
    ["K7M2QXZ"],
    ["K7M2Q0"],
    ["K7M2QO"],
    ["K7M2QI"],
    ["K7M2QL"],
    ["K7M2Q1"],
    [""],
  ])("refuses %j", (input) => {
    expect(normalizeInviteCode(input)).toBeNull();
  });

  it("gives back any valid code however it is typed", () => {
    fc.assert(
      fc.property(validCode, fc.boolean(), fc.nat({ max: 3 }), (code, lower, spaces) => {
        const typed = (lower ? code.toLowerCase() : code).split("").join(" ".repeat(spaces % 2));
        expect(normalizeInviteCode(typed)).toBe(code);
      }),
    );
  });

  it("is idempotent", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const once = normalizeInviteCode(input);
        if (once !== null) expect(normalizeInviteCode(once)).toBe(once);
      }),
    );
  });

  it("reads back a formatted code", () => {
    fc.assert(
      fc.property(validCode, (code) => {
        expect(normalizeInviteCode(formatInviteCode(code))).toBe(code);
      }),
    );
  });
});

describe("validateLeagueName", () => {
  it("trims and collapses the spaces", () => {
    expect(validateLeagueName("  Les   Foulées  ")).toEqual({ ok: true, name: "Les Foulées" });
  });

  it.each([["Club d'athlé 🏃"], ["AC Montreuil #2"], ["Équipe (relais) & co"], ["Ab"]])(
    "accepts %j",
    (name) => {
      expect(validateLeagueName(name).ok).toBe(true);
    },
  );

  it.each([["A"], ["   "], ["x".repeat(41)], ["<script>"], ["Bell\u0007"]])(
    "refuses %j",
    (name) => {
      expect(validateLeagueName(name)).toEqual({ ok: false, code: "LEAGUE_NAME_INVALID" });
    },
  );

  it.each([
    ["a zero-width space", "Ligue Off\u200Bicielle"],
    ["only invisible characters", "\u200B\u200B"],
    ["a right-to-left override", "Ligue \u202Eelleiciffo"],
    ["a Cyrillic look-alike", "Ligue \u043Efficielle"],
    ["a Greek look-alike", "Ligue \u03BFfficielle"],
    ["a mathematical letter", "Ligue \u{1D4DE}"],
    ["a soft hyphen", "Off\u00ADicielle"],
    ["stacked accents", `Ligue${"\u0301".repeat(8)}`],
    ["right-to-left letters", "\u062F\u0648\u0631\u064A"],
  ])("refuses a name with %s (#1762)", (_, name) => {
    expect(validateLeagueName(name)).toEqual({ ok: false, code: "LEAGUE_NAME_INVALID" });
  });

  it("composes an accent typed as a letter plus a combining mark", () => {
    expect(validateLeagueName("Le\u0301a")).toEqual({ ok: true, name: "Léa" });
  });

  it("accepts the French letters and a flag", () => {
    expect(validateLeagueName("Œuvre çà ÿ L’Été 🇫🇷").ok).toBe(true);
  });

  it("accepts a name of exactly 40 characters", () => {
    expect(validateLeagueName("x".repeat(40)).ok).toBe(true);
  });
});

describe("leagueCapacity", () => {
  it("lets 200 players in a public league and 50 in a private one", () => {
    expect(leagueCapacity(true)).toBe(PUBLIC_LEAGUE_MAX_MEMBERS);
    expect(PUBLIC_LEAGUE_MAX_MEMBERS).toBe(200);
    expect(leagueCapacity(false)).toBe(LEAGUE_MAX_MEMBERS);
  });
});

describe("publicLeaguesNotice", () => {
  // Shown when no public league is left to join; my public leagues are not in that list (#496).
  it("says I already own the only public league when it is mine and I am in no other", () => {
    expect(publicLeaguesNotice([{ ownerId: "me" }], "me")).toBe("only_mine");
  });

  it("says there is no other one when I am in a public league I do not own", () => {
    expect(publicLeaguesNotice([{ ownerId: "someone" }], "me")).toBe("no_other");
  });

  it("says there is no other one when I am in several public leagues", () => {
    expect(publicLeaguesNotice([{ ownerId: "me" }, { ownerId: "someone" }], "me")).toBe("no_other");
  });

  it("keeps the plain message when I am in no public league", () => {
    expect(publicLeaguesNotice([], "me")).toBe("empty");
  });
});

describe("leagueAddChoice", () => {
  it("says nothing is coming when the league is empty and no competition can be added", () => {
    expect(leagueAddChoice({ counted: 0, addable: 0 })).toBe("nothing-coming");
  });

  it("offers the choices when a coming competition can be added", () => {
    expect(leagueAddChoice({ counted: 0, addable: 2 })).toBe("choices");
    expect(leagueAddChoice({ counted: 3, addable: 1 })).toBe("choices");
  });

  it("says everything is already added when the league counts some and nothing is left", () => {
    expect(leagueAddChoice({ counted: 2, addable: 0 })).toBe("all-added");
  });
});

describe("isOpenToLeagues", () => {
  // 13 Nov 2026, 18:00 in Paris.
  const now = "2026-11-13T17:00:00Z";

  it("offers a competition still to come", () => {
    expect(isOpenToLeagues({ endsOn: "2026-11-21" }, now)).toBe(true);
  });

  it("offers a competition under way, up to its last day", () => {
    expect(isOpenToLeagues({ endsOn: "2026-11-14" }, now)).toBe(true);
    expect(isOpenToLeagues({ endsOn: "2026-11-13" }, now)).toBe(true);
  });

  it("never offers a finished competition", () => {
    expect(isOpenToLeagues({ endsOn: "2026-11-12" }, now)).toBe(false);
  });

  it("reads the day in Paris time: after midnight in Paris, yesterday's competition is over", () => {
    // 23:30 UTC on the 13th is already 00:30 on the 14th in Paris.
    expect(isOpenToLeagues({ endsOn: "2026-11-13" }, "2026-11-13T23:30:00Z")).toBe(false);
    expect(isOpenToLeagues({ endsOn: "2026-11-13" }, "2026-11-13T22:30:00Z")).toBe(true);
  });
});

describe("countsSinceEntry", () => {
  const entered = "2026-11-13T17:00:00.000Z";

  it("leaves out an event locked just before the competition entered the league", () => {
    expect(countsSinceEntry("2026-11-13T16:59:00.000Z", entered)).toBe(false);
  });

  it("counts an event locked just after", () => {
    expect(countsSinceEntry("2026-11-13T17:01:00.000Z", entered)).toBe(true);
  });

  it("counts every event of a competition counted from the start (no entry date)", () => {
    expect(countsSinceEntry("2020-01-01T00:00:00.000Z", null)).toBe(true);
    expect(countsSinceEntry("2020-01-01T00:00:00.000Z", undefined)).toBe(true);
  });

  it("counts an event whose lock time is unknown", () => {
    expect(countsSinceEntry(undefined, entered)).toBe(true);
  });
});

describe("countsForMember", () => {
  const joinedAt = "2026-11-10T10:00:00.000Z";

  it("counts an event locked after the member joined", () => {
    expect(countsForMember({ joinedAt }, "2026-11-10T10:00:00.000Z")).toBe(true);
  });

  it("leaves out an event locked before the member joined", () => {
    expect(countsForMember({ joinedAt }, "2026-11-10T09:59:00.000Z")).toBe(false);
  });

  it("counts the events locked before a member left, not the ones after", () => {
    const gone = { joinedAt, leftAt: "2026-11-12T10:00:00.000Z" };
    expect(countsForMember(gone, "2026-11-12T09:59:00.000Z")).toBe(true);
    expect(countsForMember(gone, "2026-11-12T10:00:00.000Z")).toBe(false);
  });

  it("leaves out the events locked while a member who came back was away", () => {
    const back = {
      joinedAt,
      absences: [{ leftAt: "2026-11-12T10:00:00.000Z", backAt: "2026-11-14T10:00:00.000Z" }],
    };
    expect(countsForMember(back, "2026-11-11T10:00:00.000Z")).toBe(true);
    expect(countsForMember(back, "2026-11-13T10:00:00.000Z")).toBe(false);
    expect(countsForMember(back, "2026-11-14T10:00:00.000Z")).toBe(true);
  });

  it("counts an event whose lock time or the arrival is unknown", () => {
    expect(countsForMember({ joinedAt }, undefined)).toBe(true);
    expect(countsForMember({}, "2020-01-01T00:00:00.000Z")).toBe(true);
  });
});
