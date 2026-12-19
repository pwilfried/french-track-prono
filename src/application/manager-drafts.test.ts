import { describe, expect, it } from "vitest";

import { MAX_BID_DIGITS } from "@/domain/manager-bid";
import type { CatalogueAthlete } from "@/domain/manager-catalogue";

import { UseCaseError } from "./errors";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import {
  getMyManagerDraft,
  placeManagerDraft,
  validateManagerDraft,
  withdrawManagerDraft,
  type DraftOutcome,
  type ManagerDraftRepository,
} from "./manager-drafts";

const athlete = (athleteId: string, name: string, price: number): CatalogueAthlete => ({
  athleteId,
  slug: athleteId,
  name,
  countryCode: "FRA",
  sex: "F",
  discipline: "100 m",
  family: "sprint",
  pb: null,
  sb: null,
  price,
  available: true,
  races: 0,
  scheduled: 0,
});

const catalogue: ManagerCatalogueRepository = {
  list: async () => [athlete("a1", "Zoé Fictive", 10), athlete("a2", "Anna Fictive", 15)],
};

function drafts(
  answer: DraftOutcome = "placed",
  validated: Awaited<ReturnType<ManagerDraftRepository["validate"]>> = [],
) {
  const placed: [string, string, number][] = [];
  const withdrawn: [string, string][] = [];
  const repository: ManagerDraftRepository = {
    mine: async (leagueId) =>
      leagueId === "l1"
        ? [
            { athleteId: "a1", amount: 30, bidAt: "2027-01-02T10:00:00.000Z" },
            { athleteId: "a2", amount: 15, bidAt: "2027-01-02T11:00:00.000Z" },
          ]
        : "not_member",
    place: async (leagueId, athleteId, amount) => {
      placed.push([leagueId, athleteId, amount]);
      return answer;
    },
    withdraw: async (leagueId, athleteId) => {
      withdrawn.push([leagueId, athleteId]);
      return answer === "placed" ? "withdrawn" : "draft_closed";
    },
    validate: async () => validated,
  };
  return { repository, placed, withdrawn };
}

const code = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
};

describe("getMyManagerDraft", () => {
  it("shows a participant their own draft by athlete name and the credits it reserves", async () => {
    // Given a draft of two lines
    const { repository } = drafts();
    // When the player reads it
    const view = await getMyManagerDraft({ drafts: repository, catalogue }).execute({
      leagueId: "l1",
    });
    // Then the lines are by name, and they reserve 45 credits
    expect(view.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Anna Fictive", 15],
      ["Zoé Fictive", 30],
    ]);
    expect(view.reserved).toBe(45);
  });

  it("answers LEAGUE_NOT_FOUND to a player who is not in the league", async () => {
    const { repository } = drafts();
    expect(
      await code(getMyManagerDraft({ drafts: repository, catalogue }).execute({ leagueId: "l9" })),
    ).toBe("LEAGUE_NOT_FOUND");
  });
});

describe("placeManagerDraft", () => {
  it("drafts a bid before the mercato opens, with its amount in whole credits", async () => {
    const { repository, placed } = drafts();
    await placeManagerDraft({ drafts: repository }).execute({
      leagueId: "l1",
      athleteId: "a1",
      amount: " 25 ",
    });
    expect(placed).toEqual([["l1", "a1", 25]]);
  });

  it("refuses an amount that is not a whole number of credits, without asking the database", async () => {
    const { repository, placed } = drafts();
    for (const amount of ["", "0", "2.5", "-3", "dix", "9".repeat(MAX_BID_DIGITS + 1)]) {
      expect(
        await code(
          placeManagerDraft({ drafts: repository }).execute({
            leagueId: "l1",
            athleteId: "a1",
            amount,
          }),
        ),
      ).toBe("MANAGER_BID_INVALID");
    }
    expect(placed).toEqual([]);
  });

  it("checks a line as a bid: the price, the budget and a closed draft", async () => {
    const cases: [DraftOutcome, string][] = [
      ["below_price", "MANAGER_BID_BELOW_PRICE"],
      ["over_budget", "MANAGER_BID_OVER_BUDGET"],
      ["taken", "ATHLETE_TAKEN"],
      ["draft_closed", "MANAGER_DRAFT_CLOSED"],
      ["not_member", "LEAGUE_NOT_FOUND"],
    ];
    for (const [answer, expected] of cases) {
      const { repository } = drafts(answer);
      expect(
        await code(
          placeManagerDraft({ drafts: repository }).execute({
            leagueId: "l1",
            athleteId: "a1",
            amount: "10",
          }),
        ),
      ).toBe(expected);
    }
  });
});

describe("withdrawManagerDraft", () => {
  it("withdraws a line of the draft", async () => {
    const { repository, withdrawn } = drafts();
    await withdrawManagerDraft({ drafts: repository }).execute({ leagueId: "l1", athleteId: "a2" });
    expect(withdrawn).toEqual([["l1", "a2"]]);
  });

  it("answers MANAGER_DRAFT_CLOSED once round 1 is over", async () => {
    const { repository } = drafts("draft_closed");
    expect(
      await code(
        withdrawManagerDraft({ drafts: repository }).execute({ leagueId: "l1", athleteId: "a2" }),
      ),
    ).toBe("MANAGER_DRAFT_CLOSED");
  });
});

describe("validateManagerDraft", () => {
  it("places the draft as bids of round 1 and says which lines were set aside and why", async () => {
    // Given a draft whose line on a2 no longer fits the budget
    const { repository } = drafts("placed", [{ athleteId: "a2", refusal: "over_budget" }]);
    // When the player validates it
    const result = await validateManagerDraft({ drafts: repository }).execute({ leagueId: "l1" });
    // Then they learn which line was set aside, and why
    expect(result.setAside).toEqual([{ athleteId: "a2", code: "MANAGER_BID_OVER_BUDGET" }]);
  });

  it("refuses a validation before the mercato opens or once round 1 is over", async () => {
    for (const [answer, expected] of [
      ["mercato_closed", "MERCATO_NOT_OPEN"],
      ["draft_closed", "MANAGER_DRAFT_CLOSED"],
      ["round_done", "ROUND_DONE"],
    ] as const) {
      const { repository } = drafts("placed", answer);
      expect(
        await code(validateManagerDraft({ drafts: repository }).execute({ leagueId: "l1" })),
      ).toBe(expected);
    }
  });
});
