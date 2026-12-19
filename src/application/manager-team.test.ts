import { describe, expect, it } from "vitest";

import type { CatalogueAthlete } from "@/domain/manager-catalogue";
import type { ManagerRules } from "@/domain/manager-rules";

import { UseCaseError } from "./errors";
import type { ManagerBidRepository, MyManagerBids } from "./manager-bids";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import type { ManagerLeagueFile, ManagerLeagueRepository } from "./manager-leagues";
import { getMyManagerTeam } from "./manager-team";

const athlete = (
  athleteId: string,
  name: string,
  family: CatalogueAthlete["family"],
  sex: CatalogueAthlete["sex"] = "F",
): CatalogueAthlete => ({
  athleteId,
  slug: athleteId,
  name,
  countryCode: "FRA",
  sex,
  discipline: family === "throws" ? "Poids" : "100 m",
  family,
  pb: null,
  sb: null,
  price: 5,
  available: false,
  races: 0,
  scheduled: 0,
});

const catalogue: ManagerCatalogueRepository = {
  list: async () => [
    athlete("a1", "Zoé Fictive", "sprint"),
    athlete("a2", "Anna Fictive", "sprint"),
    athlete("a3", "Hugo Démo", "throws", "M"),
  ],
};

const rules = {
  budget: 100,
  minTeamSize: 3,
  quotas: [
    { family: "sprint", min: 2, minPerSex: 0, maxPerSex: 2 },
    { family: "throws", min: 1, minPerSex: 0, maxPerSex: 1 },
  ],
} as ManagerRules;

const leagues = (found: boolean): ManagerLeagueRepository =>
  ({
    find: async (id: string) => (found ? ({ id, rules } as unknown as ManagerLeagueFile) : null),
  }) as unknown as ManagerLeagueRepository;

const bids = (mine: MyManagerBids | "not_member"): ManagerBidRepository => ({
  mine: async () => mine,
  place: async () => "placed",
  withdraw: async () => "withdrawn",
  closeMine: async () => "closed",
  finishRound: async () => "finished",
});

const closed = (team: MyManagerBids["team"]): MyManagerBids => ({
  budget: 100,
  mercatoOpen: false,
  mercatoClosed: true,
  mercatoDone: false,
  roundEndsAt: null,
  round: null,
  team,
  bids: [],
});

describe("getMyManagerTeam", () => {
  it("shows the player's athletes by name, the price paid and the credits left", async () => {
    // Given a closed mercato in which the player won three athletes
    const mine = closed([
      { athleteId: "a1", amount: 30, round: 1 },
      { athleteId: "a3", amount: 12, round: 2 },
      { athleteId: "a2", amount: 20, round: 1 },
    ]);

    // When they open their team
    const team = await getMyManagerTeam({
      managerLeagues: leagues(true),
      bids: bids(mine),
      catalogue,
    }).execute({ leagueId: "l1" });

    // Then they see every athlete, what they paid, and a team that misses nothing
    expect(team).toMatchObject({
      mercatoClosed: true,
      minTeamSize: 3,
      budget: 100,
      spent: 62,
      left: 38,
      unmet: [],
    });
    expect(team.athletes.map((a) => [a.name, a.discipline, a.paid])).toEqual([
      ["Anna Fictive", "100 m", 20],
      ["Hugo Démo", "Poids", 12],
      ["Zoé Fictive", "100 m", 30],
    ]);
  });

  it("says which quota an incomplete team could not fill", async () => {
    const mine = closed([
      { athleteId: "a1", amount: 30, round: 1 },
      { athleteId: "a2", amount: 20, round: 1 },
    ]);

    const team = await getMyManagerTeam({
      managerLeagues: leagues(true),
      bids: bids(mine),
      catalogue,
    }).execute({ leagueId: "l1" });

    expect(team.athletes).toHaveLength(2);
    expect(team.unmet).toEqual([{ family: "throws", sex: null }]);
  });

  it("lists the athletes still free, whom a « Transfert express » may sign (#1249)", async () => {
    // Given Zoé is in the team and two athletes are still free in the league
    const withFree: ManagerCatalogueRepository = {
      list: async () => [
        athlete("a1", "Zoé Fictive", "sprint"),
        { ...athlete("f2", "Lou Libre", "sprint"), available: true, price: 12 },
        { ...athlete("f1", "Eva Libre", "throws"), available: true },
      ],
    };

    // When the player opens their team
    const team = await getMyManagerTeam({
      managerLeagues: leagues(true),
      bids: bids(closed([{ athleteId: "a1", amount: 30, round: 1 }])),
      catalogue: withFree,
    }).execute({ leagueId: "l1" });

    // Then they see the free athletes by name, with their price, and the quotas of the league
    expect(team.free).toEqual([
      {
        athleteId: "f1",
        name: "Eva Libre",
        sex: "F",
        family: "throws",
        price: 5,
        countryCode: "FRA",
        discipline: "Poids",
      },
      {
        athleteId: "f2",
        name: "Lou Libre",
        sex: "F",
        family: "sprint",
        price: 12,
        countryCode: "FRA",
        discipline: "100 m",
      },
    ]);
    expect(team.quotas).toEqual(rules.quotas);
  });

  it("refuses a league the player is not in", async () => {
    await expect(
      getMyManagerTeam({
        managerLeagues: leagues(false),
        bids: bids("not_member"),
        catalogue,
      }).execute({ leagueId: "l1" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });
});
