import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  cancelJokerCut,
  changeLeagueJokers,
  cutJoker,
  finishJokerCut,
  getEventLeagueJokers,
  getJokerBoard,
  getLeagueJokerChoice,
  getMyLeagueJokers,
  getSpyTrend,
  listJokerChoices,
  playLeagueJoker,
  restoreJoker,
  setJokerActive,
  type JokerCutOrder,
  type JokerOutcome,
  type LeagueJokerPlay,
  type LeagueJokerRepository,
} from "./league-jokers";

const ALL = ["double", "all_or_nothing", "safety_net", "spy", "outsider"];

/** A league « amis » with every joker, « club » with none; the plays as the database keeps them. */
function jokersOf(plays: LeagueJokerPlay[] = [], outcome: JokerOutcome = "done") {
  const calls: string[] = [];
  const repository: LeagueJokerRepository = {
    catalogue: async () =>
      [...ALL, "chrono"].map((joker) => ({
        joker,
        active: joker !== "outsider",
        // The chrono was turned on a week before 24 Dec 2026; the double long ago (#2043).
        activatedAt:
          joker === "chrono"
            ? "2026-12-17T08:00:00Z"
            : joker === "double"
              ? "2026-10-01T08:00:00Z"
              : null,
      })),
    setActive: async (_game, joker) => (joker === "unknown" ? "unknown" : "saved"),
    stats: async () =>
      [...ALL, "chrono"].map((joker) => ({
        joker,
        leagues: 20,
        told: joker === "outsider" ? 3 : 0,
        others: joker === "outsider" ? 17 : 20,
        played: joker === "chrono" ? 0 : 12,
        playedLeagues: joker === "chrono" ? 0 : joker === "spy" ? 1 : 10,
        measured: joker === "chrono" || joker === "spy" ? 0 : 12,
        points: joker === "chrono" || joker === "spy" ? null : 4.5,
        winners: joker === "chrono" || joker === "spy" ? 0 : 6,
      })),
    cuts: async () => [],
    cut: async () => "planned",
    cancelCut: async () => "cancelled",
    finishCut: async () => "done",
    restore: async () => "saved",
    leagueJokers: async (leagueId) => (leagueId === "amis" ? [...ALL, "retired_kind"] : []),
    plays: async (leagueId) => (leagueId === "amis" ? plays : []),
    play: async (leagueId, eventId, joker, target, mark) => {
      calls.push(
        [`play ${leagueId} ${eventId} ${joker}`, target, mark].filter((x) => x != null).join(" "),
      );
      return outcome;
    },
    remove: async (leagueId, eventId) => {
      calls.push(`remove ${leagueId} ${eventId}`);
      return outcome;
    },
    spyTrend: async () => [],
    setLeagueJokers: async (leagueId, jokers) => {
      calls.push(`set ${leagueId} ${jokers.join(",")}`);
      return leagueId === "amis" ? "saved" : leagueId === "started" ? "frozen" : "not_owner";
    },
    jokersEditable: async (leagueId) => leagueId === "amis",
    newJokers: async (leagueId) => (leagueId === "amis" ? ["chrono", "retired_kind"] : []),
  };
  return { repository, calls };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return null;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
};

describe("league jokers", () => {
  it("shows my jokers left and played in a league, without those of the others", async () => {
    // Given my Double on e1 and Bob's Spy on e2 in « amis »
    const { repository } = jokersOf([
      { userId: "me", eventId: "e1", joker: "double" },
      { userId: "bob", eventId: "e2", joker: "spy" },
    ]);

    // When I open the league
    const hand = await getMyLeagueJokers({ jokers: repository }).execute({
      leagueId: "amis",
      userId: "me",
    });

    // Then the Double is played on e1, the four others are left, an unknown kind is ignored
    expect(hand.used).toEqual([{ userId: "me", eventId: "e1", joker: "double" }]);
    expect(hand.remaining).toEqual(["all_or_nothing", "safety_net", "spy", "outsider"]);
  });

  it("plays a joker, or takes it back when none is chosen", async () => {
    const { repository, calls } = jokersOf();
    const play = playLeagueJoker({ jokers: repository });

    await play.execute({ leagueId: "amis", eventId: "e1", joker: "double" });
    await play.execute({ leagueId: "amis", eventId: "e1", joker: null });

    expect(calls).toEqual(["play amis e1 double", "remove amis e1"]);
  });

  it("puts a chrono down with the winner's mark (#1248)", async () => {
    const { repository, calls } = jokersOf();

    await playLeagueJoker({ jokers: repository }).execute({
      leagueId: "amis",
      eventId: "e1",
      joker: "chrono",
      mark: 9.85,
    });

    expect(calls).toEqual(["play amis e1 chrono 9.85"]);
  });

  it.each([
    ["not_available", "JOKER_NOT_AVAILABLE"],
    ["spy_spent", "JOKER_SPY_SPENT"],
    ["spy_too_early", "JOKER_SPY_TOO_EARLY"],
    ["not_in_league", "JOKER_NOT_IN_LEAGUE"],
    ["locked", "JOKER_LOCKED"],
    ["not_member", "LEAGUE_NOT_FOUND"],
    ["bad_mark", "JOKER_BAD_MARK"],
    ["cocorico_off", "JOKER_COCORICO_OFF"],
  ] as const)("turns the outcome %s into the code %s", async (outcome, code) => {
    const { repository } = jokersOf([], outcome);

    expect(
      await codeOf(
        playLeagueJoker({ jokers: repository }).execute({
          leagueId: "amis",
          eventId: "e1",
          joker: "safety_net",
        }),
      ),
    ).toBe(code);
  });

  it("refuses the spy in a league the prediction does not count in, like any other joker", async () => {
    // Given a league switched off for my prediction: the database answers not_in_league
    const { repository } = jokersOf([], "not_in_league");

    // When I play the spy there
    const code = await codeOf(
      playLeagueJoker({ jokers: repository }).execute({
        leagueId: "amis",
        eventId: "e1",
        joker: "spy",
      }),
    );

    // Then it is refused with an enumerated code
    expect(code).toBe("JOKER_NOT_IN_LEAGUE");
  });

  it("shows my jokers of an event in each league that has some, a league without joker left out", async () => {
    const { repository } = jokersOf([{ userId: "me", eventId: "e1", joker: "outsider" }]);

    const leagues = await getEventLeagueJokers({ jokers: repository }).execute({
      userId: "me",
      leagueIds: ["amis", "club"],
      event: { id: "e1", open: true },
    });

    expect(leagues).toHaveLength(1);
    expect(leagues[0]).toMatchObject({
      leagueId: "amis",
      hand: { onEvent: "outsider", canChange: true },
    });
  });

  it("marks « Nouveau » the cards the admin turned on less than 30 days ago (#2043)", async () => {
    const { repository } = jokersOf();

    expect(
      await listJokerChoices({ jokers: repository }).execute({
        game: "predictions",
        now: new Date("2026-12-24T12:00:00Z"),
      }),
    ).toEqual({
      available: ["double", "all_or_nothing", "safety_net", "spy", "chrono"],
      fresh: ["chrono"],
    });
  });

  it("splits the back-office between the jokers to turn on and the ones to choose from (#1312)", async () => {
    const { repository } = jokersOf();

    const board = await getJokerBoard({ jokers: repository }).execute({ game: "predictions" });

    expect(board.off.map((c) => [c.joker, c.stats.told])).toEqual([["outsider", 3]]);
    expect(board.on.map((c) => c.joker)).toEqual([
      "double",
      "all_or_nothing",
      "safety_net",
      "spy",
      "chrono",
    ]);
    // Turned on last, no figures yet: wait for them before the next one.
    expect(board.watch).toBe("chrono");
    // Played in 1 of its 20 leagues, the others in half of them; the chrono has just arrived.
    expect(board.on.filter((c) => c.rare).map((c) => c.joker)).toEqual(["spy"]);
  });

  it("gives the figures of the jokers to an admin only (#1312)", async () => {
    const jokers = {
      catalogue: async () => [],
      stats: async () => "not_admin" as const,
      cuts: async () => [],
    };

    expect(await codeOf(getJokerBoard({ jokers }).execute({ game: "manager" }))).toBe("NOT_ADMIN");
  });

  it("refuses to turn on a joker the catalogue does not know", async () => {
    const { repository } = jokersOf();
    const notAdmin = { setActive: async () => "not_admin" as const };

    expect(
      await codeOf(
        setJokerActive({ jokers: repository }).execute({
          game: "predictions",
          joker: "unknown",
          active: true,
        }),
      ),
    ).toBe("JOKERS_UNAVAILABLE");
    expect(
      await codeOf(
        setJokerActive({ jokers: notAdmin }).execute({
          game: "predictions",
          joker: "spy",
          active: false,
        }),
      ),
    ).toBe("NOT_ADMIN");
  });

  it("shows the spy the most picked athlete at each place of the league, without a count", async () => {
    // Given what the database keeps of the spy in « amis »: a leader first, a tie second
    const { repository } = jokersOf();
    repository.spyTrend = async (leagueId) => {
      if (leagueId !== "amis") throw new UseCaseError("JOKER_NOT_AVAILABLE");
      return [{ place: "first", athleteId: "a" }];
    };

    // When I read the trend of the event
    const trend = await getSpyTrend({ jokers: repository }).execute({
      leagueId: "amis",
      eventId: "e1",
    });

    // Then each place shows its most picked athlete only, and the tied place nothing
    expect(trend).toEqual([{ place: "first", athleteId: "a" }]);
    expect(
      await codeOf(
        getSpyTrend({ jokers: repository }).execute({ leagueId: "club", eventId: "e1" }),
      ),
    ).toBe("JOKER_NOT_AVAILABLE");
  });

  it("lets the creator change the 5 jokers, in the order of the catalogue (#2043)", async () => {
    // Given the creator of « amis », before its first lock
    const { repository, calls } = jokersOf();

    // When they keep Chaos
    await changeLeagueJokers({ jokers: repository }).execute({
      leagueId: "amis",
      jokers: ["chrono", "mirror", "sabotage", "all_or_nothing", "double"],
    });

    // Then the league gets the 5 cards
    expect(calls).toEqual(["set amis double,all_or_nothing,sabotage,mirror,chrono"]);
  });

  it("refuses a card sent twice without asking the database (#2043)", async () => {
    const { repository, calls } = jokersOf();

    expect(
      await codeOf(
        changeLeagueJokers({ jokers: repository }).execute({
          leagueId: "amis",
          jokers: ["double", "double", "spy", "chrono", "mirror"],
        }),
      ),
    ).toBe("LEAGUE_JOKERS_INVALID");
    expect(calls).toEqual([]);
  });

  it("sends fewer than 5 cards: the database knows how many are left (#2549)", async () => {
    const { repository, calls } = jokersOf();

    await changeLeagueJokers({ jokers: repository }).execute({
      leagueId: "amis",
      jokers: ["spy", "double"],
    });

    expect(calls).toEqual(["set amis double,spy"]);
  });

  it("says why the jokers did not change: not the creator, or the league started (#2043)", async () => {
    const { repository } = jokersOf();
    const change = (leagueId: string) =>
      codeOf(
        changeLeagueJokers({ jokers: repository }).execute({
          leagueId,
          jokers: ["double", "all_or_nothing", "safety_net", "spy", "outsider"],
        }),
      );

    expect(await change("club")).toBe("NOT_LEAGUE_OWNER");
    expect(await change("started")).toBe("LEAGUE_JOKERS_FROZEN");
  });

  it("reads the jokers of a league, whether they can still change and the new ones offered to the creator (#2043)", async () => {
    const { repository } = jokersOf();

    expect(
      await getLeagueJokerChoice({ jokers: repository }).execute({ leagueId: "amis" }),
    ).toEqual({
      jokers: ["double", "all_or_nothing", "safety_net", "spy", "outsider"],
      editable: true,
      offered: ["chrono"],
    });
    expect(
      await getLeagueJokerChoice({ jokers: repository }).execute({ leagueId: "club" }),
    ).toEqual({ jokers: [], editable: false, offered: [] });
  });
});

describe("the emergency stop of a joker (#2378)", () => {
  const announce = (reason: string) => ({ title: "Joker retiré", subtitle: `Motif ${reason}` });

  it("stops a joker everywhere for a reason, which the players are told", async () => {
    const orders: JokerCutOrder[] = [];
    const jokers = {
      cut: async (_game: string, _joker: string, order: JokerCutOrder) => {
        orders.push(order);
        return "planned" as const;
      },
    };

    await cutJoker({ jokers }).execute({
      game: "predictions",
      joker: "double",
      reason: "too_strong",
      announce,
    });

    expect(orders).toEqual([
      {
        reason: "too_strong",
        announcement: { title: "Joker retiré", subtitle: "Motif too_strong" },
      },
    ]);
  });

  it("never asks for a stop without one of the three reasons", async () => {
    let asked = false;
    const jokers = {
      cut: async () => {
        asked = true;
        return "planned" as const;
      },
    };
    const input = { game: "manager", joker: "scout", reason: "", announce } as const;

    expect(await codeOf(cutJoker({ jokers }).execute(input))).toBe("JOKER_CUT_REASON_MISSING");
    expect(asked).toBe(false);
  });

  it.each([
    ["not_admin", "NOT_ADMIN"],
    ["already_off", "JOKER_ALREADY_OFF"],
    ["unknown", "JOKERS_UNAVAILABLE"],
  ] as const)("turns the refusal %s of a stop into the code %s", async (outcome, code) => {
    const input = { game: "manager", joker: "scout", reason: "bug", announce } as const;

    expect(await codeOf(cutJoker({ jokers: { cut: async () => outcome } }).execute(input))).toBe(
      code,
    );
  });

  it("says when it is too late to cancel, too early to finish, and nothing to put back", async () => {
    const jokers = {
      cancelCut: async () => "too_late" as const,
      finishCut: async () => "waiting" as const,
      restore: async () => "unknown" as const,
    };

    expect(await codeOf(cancelJokerCut({ jokers }).execute({ id: "c1" }))).toBe(
      "JOKER_CUT_TOO_LATE",
    );
    expect(await finishJokerCut({ jokers }).execute({ id: "c1" })).toEqual({ done: false });
    expect(
      await codeOf(restoreJoker({ jokers }).execute({ game: "manager", joker: "scout" })),
    ).toBe("JOKERS_UNAVAILABLE");
  });

  it("shows a stopped joker apart from the ones to turn on; one waiting is still in play", async () => {
    const { repository } = jokersOf();
    const cut = { id: "c", reason: "bug" as const, seconds: 0, cards: 2 };
    const jokers = {
      ...repository,
      // « Outsider » is off in the catalogue, stopped; « Double » still has a few seconds.
      cuts: async () => [
        { ...cut, joker: "outsider", done: true },
        { ...cut, joker: "double", seconds: 8, done: false },
      ],
    };

    const board = await getJokerBoard({ jokers }).execute({ game: "predictions" });

    expect(board.stopped.map((c) => c.joker)).toEqual(["outsider"]);
    expect(board.off).toEqual([]);
    expect(board.on.find((c) => c.joker === "double")?.cut?.seconds).toBe(8);
  });
});
