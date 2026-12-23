import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  coachManagerLineup,
  getExpressTransfer,
  getMyManagerJokers,
  playManagerJoker,
  removeManagerJoker,
  signExpressTransfer,
  type ExpressTransferState,
  type JokerDuel,
  type ManagerJokerOutcome,
  type ManagerJokerPlayRow,
  type ManagerJokerRepository,
  type StarterRecord,
} from "./manager-jokers";

const JOKERS = [
  "captain",
  "false_start",
  "extended_bench",
  "coaching",
  "home_advantage",
  "personal_best",
  "scout",
  "express_transfer",
];

const row = (over: Partial<ManagerJokerPlayRow>): ManagerJokerPlayRow => ({
  userId: "zoe",
  competitionId: "c1",
  kind: "captain",
  athleteId: "z1",
  discipline: null,
  replacedId: null,
  coached: false,
  ...over,
});

/** Zoé at home against Max on c1; the plays as the database shows them to her. */
function jokersOf(
  plays: ManagerJokerPlayRow[],
  options: {
    duel?: JokerDuel | null | "not_member";
    outcome?: ManagerJokerOutcome;
    records?: StarterRecord[];
    transfer?: ExpressTransferState | "not_member";
  } = {},
) {
  const calls: unknown[][] = [];
  const duel: JokerDuel = {
    home: true,
    opponentId: "max",
    opponentTeam: [{ athleteId: "m1", name: "Mia Fictive" }],
  };
  const outcome = options.outcome ?? "done";
  const jokers: ManagerJokerRepository = {
    leagueJokers: async () => [...JOKERS, "retired_joker"],
    plays: async () => plays,
    duel: async () => (options.duel === undefined ? duel : options.duel),
    starterRecords: async (...args) => (calls.push(["records", ...args]), options.records ?? []),
    play: async (...args) => (calls.push(["play", ...args]), outcome),
    remove: async (...args) => (calls.push(["remove", ...args]), outcome),
    coach: async (...args) => (calls.push(["coach", ...args]), outcome),
    scout: async (...args) => (
      calls.push(["scout", ...args]),
      {
        starters: [
          { athleteId: "m1", name: "Mia Fictive", family: "sprint" },
          { athleteId: "m2", name: "Max Fictif", family: "throws" },
        ],
        captain: true,
      }
    ),
    transferState: async () => options.transfer ?? { inLeague: true, used: null, open: true },
    transfer: async (...args) => (calls.push(["transfer", ...args]), outcome),
  };
  return { ports: { jokers, userId: "zoe" }, calls };
}

describe("the Manager jokers of a matchday", () => {
  it("shows the hand, the joker chosen with the lineup and the opponent's team to aim at", async () => {
    // Given Zoé made Z1 her captain on c1 and played the false start on c2; Max's joker on c1
    const { ports } = jokersOf([
      row({}),
      row({ competitionId: "c2", kind: "false_start", athleteId: "m1" }),
      row({ userId: "max", kind: "home_advantage", athleteId: null }),
    ]);

    // When she opens her lineup of c1
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" });

    // Then she sees her captain, the jokers left (a joker unknown to the code is not shown) and
    // Max's joker, which the database only shows once locked
    expect(seen.mine).toMatchObject({ kind: "captain", athleteId: "z1" });
    expect(seen.hand).toMatchObject({
      remaining: [
        "extended_bench",
        "coaching",
        "home_advantage",
        "personal_best",
        "scout",
        "express_transfer",
      ],
      onMatchday: "captain",
    });
    expect(seen.opponent).toMatchObject({ userId: "max", kind: "home_advantage" });
    expect(seen.duel?.opponentTeam).toEqual([{ athleteId: "m1", name: "Mia Fictive" }]);
  });

  it("lists the record of each starter while « Record perso » can still be put down", async () => {
    // Given Zoé lines up Z1 (record 11.02 s) and Z2 (no record known)
    const records: StarterRecord[] = [
      {
        athleteId: "z1",
        discipline: "100 m",
        record: { mark: "11.02", value: 11.02, unit: "time" },
      },
      { athleteId: "z2", discipline: "100 m", record: null },
    ];
    const { ports } = jokersOf([], { records });

    // When she opens her lineup of c1
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" });

    // Then she sees both starters with their record, none for Z2
    expect(seen.records).toEqual(records);
  });

  it("does not read the records once « Record perso » is played on another matchday", async () => {
    const { ports, calls } = jokersOf(
      [row({ competitionId: "c2", kind: "personal_best", athleteId: "z1" })],
      { records: [{ athleteId: "z1", discipline: "100 m", record: null }] },
    );
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" });
    expect(seen.records).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("has no duel nor opponent's joker on a bonus matchday", async () => {
    const { ports } = jokersOf([], { duel: null });
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c3" });
    expect(seen).toMatchObject({ duel: null, mine: null, opponent: null });
  });

  it("tells a player outside the league", async () => {
    const { ports } = jokersOf([], { duel: "not_member" });
    await expect(
      getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });

  it("plays, takes back and coaches through the database", async () => {
    const { ports, calls } = jokersOf([]);
    await playManagerJoker(ports).execute({
      leagueId: "L",
      competitionId: "c1",
      kind: "false_start",
      athleteId: "m1",
    });
    await removeManagerJoker(ports).execute({ leagueId: "L", competitionId: "c1" });
    await coachManagerLineup(ports).execute({
      leagueId: "L",
      competitionId: "c1",
      outId: "z1",
      inId: "z2",
    });
    expect(calls).toEqual([
      ["play", "L", "c1", "false_start", "m1"],
      ["remove", "L", "c1"],
      ["coach", "L", "c1", "z1", "z2"],
    ]);
  });

  it.each([
    ["locked", "LINEUP_LOCKED"],
    ["not_available", "JOKER_NOT_AVAILABLE"],
    ["no_duel", "MANAGER_JOKER_NO_DUEL"],
    ["away", "MANAGER_JOKER_AWAY"],
    ["bad_target", "MANAGER_JOKER_BAD_TARGET"],
    ["no_coaching", "MANAGER_JOKER_NO_COACHING"],
    ["not_member", "LEAGUE_NOT_FOUND"],
    ["scout_final", "MANAGER_SCOUT_FINAL"],
    ["transfer_closed", "MANAGER_TRANSFER_CLOSED"],
    ["over_budget", "MANAGER_TRANSFER_OVER_BUDGET"],
    ["team_not_compliant", "MANAGER_TRANSFER_NOT_COMPLIANT"],
    ["athlete_taken", "ATHLETE_TAKEN"],
  ] as const)("turns the refusal « %s » into the code %s", async (outcome, code) => {
    const { ports } = jokersOf([], { outcome });
    await expect(
      playManagerJoker(ports).execute({
        leagueId: "L",
        competitionId: "c1",
        kind: "home_advantage",
        athleteId: null,
      }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});

describe("« Scout » and « Transfert express » (#1249)", () => {
  it("shows the opponent's lineup of now by family, once Zoé put « Scout » down on the matchday", async () => {
    // Given Zoé put « Scout » down on c1
    const { ports } = jokersOf([row({ kind: "scout", athleteId: null })]);

    // When she opens her lineup of c1
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" });

    // Then she sees Max's starters, by family, and that his captain is down
    expect(seen.scouted).toEqual({
      starters: [
        { athleteId: "m1", name: "Mia Fictive", family: "sprint" },
        { athleteId: "m2", name: "Max Fictif", family: "throws" },
      ],
      byFamily: { sprint: 1, distance: 0, field: 0, jumps: 0, throws: 1 },
      captain: true,
    });
  });

  it("reads nothing of the opponent without « Scout » on the matchday", async () => {
    const { ports, calls } = jokersOf([
      row({ competitionId: "c2", kind: "scout", athleteId: null }),
    ]);
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" });
    expect(seen.scouted).toBeNull();
    expect(calls.some((c) => c[0] === "scout")).toBe(false);
  });

  it("counts « Transfert express » as played in the hand, on no matchday", async () => {
    const { ports } = jokersOf([], {
      transfer: { inLeague: true, used: { outId: "z1", inId: "f1" }, open: true },
    });
    const seen = await getMyManagerJokers(ports).execute({ leagueId: "L", competitionId: "c1" });
    expect(seen.hand.remaining).not.toContain("express_transfer");
    expect(seen.hand.used).toEqual([{ kind: "express_transfer", competitionId: null }]);
    expect(seen.hand.onMatchday).toBeNull();
  });

  it("signs a transfer through the database, and tells where the card stands", async () => {
    const { ports, calls } = jokersOf([]);
    await signExpressTransfer(ports).execute({ leagueId: "L", outId: "z1", inId: "f1" });
    expect(calls).toEqual([["transfer", "L", "z1", "f1"]]);
    expect(await getExpressTransfer(ports).execute({ leagueId: "L" })).toEqual({
      inLeague: true,
      used: null,
      open: true,
    });
  });

  it("tells a player outside the league asking for the transfer", async () => {
    const { ports } = jokersOf([], { transfer: "not_member" });
    await expect(getExpressTransfer(ports).execute({ leagueId: "L" })).rejects.toEqual(
      new UseCaseError("LEAGUE_NOT_FOUND"),
    );
  });
});
