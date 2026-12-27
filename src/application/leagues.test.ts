import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import {
  addLeagueCompetition,
  addLeagueFamily,
  closeLeague,
  reopenLeague,
  createLeague,
  joinPublicLeague,
  listPublicLeagues,
  reportLeague,
  getLeague,
  listPredictionLeagues,
  handOverLeague,
  joinLeague,
  leagueInvite,
  leagueInviteJokers,
  leaveLeague,
  listLeftLeagues,
  listMyLeagues,
  readMyLeagues,
  changeLeagueCode,
  rejoinLeague,
  removeLeagueMember,
  type League,
  type LeagueRepository,
} from "./leagues";

const league = (id: string, name: string): League => ({
  id,
  name,
  inviteCode: "K7M2QX",
  ownerId: "me",
  memberCount: 1,
  competitionSlugs: ["c"],
  isPublic: false,
});

function repository(overrides: Partial<LeagueRepository> = {}): LeagueRepository & {
  created: string[];
  competitions: string[][];
  publics: boolean[];
  families: (string[] | undefined)[];
  jokers: (readonly string[] | undefined)[];
} {
  const jokers: (readonly string[] | undefined)[] = [];
  const created: string[] = [];
  const competitions: string[][] = [];
  const publics: boolean[] = [];
  const families: (string[] | undefined)[] = [];
  return {
    created,
    competitions,
    publics,
    families,
    jokers,
    create: async (name, slugs, isPublic, chosen, hand) => {
      created.push(name);
      competitions.push(slugs);
      publics.push(isPublic);
      families.push(chosen);
      jokers.push(hand);
      return league("new", name);
    },
    join: async () => ({ outcome: "joined", leagueId: "l1" }),
    listMine: async () => [],
    members: async () => null,
    leave: async () => "left",
    handOver: async () => "done",
    addCompetition: async () => "added",
    addFamily: async () => "added",
    listPublic: async () => [],
    joinPublic: async (id) => ({ outcome: "joined", leagueId: id }),
    inviteStatus: async () => "open",
    inviteJokers: async () => null,
    report: async () => "reported",
    removeMember: async () => "removed",
    changeCode: async () => ({ outcome: "changed", code: "N3WC0D" }),
    closeLeague: async () => "closed",
    reopenLeague: async () => "reopened",
    listLeft: async () => [],
    rejoin: async (id) => ({ outcome: "joined", leagueId: id }),
    ...overrides,
  };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error);
  }
};

describe("createLeague", () => {
  it("leaves the jokers to the database when the creator chose none (#2043, #2549)", async () => {
    const leagues = repository();
    await createLeague({ leagues }).execute({ name: "Potes", competitionSlugs: ["c"] });
    expect(leagues.jokers).toEqual([undefined]);
  });

  it("sends the cards left when the admin left fewer than 5 on: the database counts them (#2549)", async () => {
    const leagues = repository();
    await createLeague({ leagues }).execute({
      name: "Potes",
      competitionSlugs: ["c"],
      jokers: ["spy", "double"],
    });
    expect(leagues.jokers).toEqual([["double", "spy"]]);
  });

  it("gives a private league the 5 jokers chosen, in the order of the catalogue (#2043)", async () => {
    const leagues = repository();
    await createLeague({ leagues }).execute({
      name: "Potes",
      competitionSlugs: ["c"],
      jokers: ["chrono", "sabotage", "mirror", "double", "all_or_nothing"],
    });
    expect(leagues.jokers).toEqual([["double", "all_or_nothing", "sabotage", "mirror", "chrono"]]);
  });

  it("refuses a private league with a sixth joker, before reaching the database (#2043)", async () => {
    const leagues = repository();
    expect(
      await codeOf(
        createLeague({ leagues }).execute({
          name: "Potes",
          competitionSlugs: ["c"],
          jokers: ["double", "all_or_nothing", "safety_net", "spy", "outsider", "chrono"],
        }),
      ),
    ).toBe("LEAGUE_JOKERS_INVALID");
    expect(leagues.created).toEqual([]);
  });

  it("leaves the jokers of a public league to the database: its 4 fixed ones (#2043)", async () => {
    const leagues = repository();
    await createLeague({ leagues }).execute({
      name: "Ouverte",
      competitionSlugs: ["c"],
      isPublic: true,
      jokers: ["sabotage", "mirror", "double", "all_or_nothing", "chrono"],
    });
    expect(leagues.jokers).toEqual([undefined]);
  });

  it("creates a league limited to the families chosen, in the order of the screen (#613)", async () => {
    const leagues = repository();
    await createLeague({ leagues }).execute({
      name: "Sprinteurs",
      competitionSlugs: ["c"],
      families: ["hurdles", "sprint", "sprint"],
    });
    expect(leagues.families).toEqual([["sprint", "hurdles"]]);
  });

  it("creates a league on all events when no family is chosen", async () => {
    const leagues = repository();
    await createLeague({ leagues }).execute({ name: "Tout", competitionSlugs: ["c"] });
    expect(leagues.families).toEqual([[]]);
  });

  it("refuses an unknown family with LEAGUE_FAMILY_INVALID, without creating anything", async () => {
    const leagues = repository();
    expect(
      await codeOf(
        createLeague({ leagues }).execute({
          name: "Curling",
          competitionSlugs: ["c"],
          families: ["curling"],
        }),
      ),
    ).toBe("LEAGUE_FAMILY_INVALID");
    expect(leagues.created).toEqual([]);
  });

  it("creates a league with the cleaned name", async () => {
    const leagues = repository();

    const created = await createLeague({ leagues }).execute({
      name: "  Les   Foulées ",
      competitionSlugs: ["c"],
    });

    expect(created.name).toBe("Les Foulées");
    expect(leagues.created).toEqual(["Les Foulées"]);
  });

  it("creates a league on several competitions, each counted once", async () => {
    const leagues = repository();

    await createLeague({ leagues }).execute({ name: "Potes", competitionSlugs: ["a", "b", "a"] });

    expect(leagues.competitions).toEqual([["a", "b"]]);
  });

  it("refuses a league without competition with LEAGUE_COMPETITION_REQUIRED, without creating anything", async () => {
    const leagues = repository();

    expect(
      await codeOf(createLeague({ leagues }).execute({ name: "Potes", competitionSlugs: [] })),
    ).toBe("LEAGUE_COMPETITION_REQUIRED");
    expect(leagues.created).toEqual([]);
  });

  it("passes on a finished competition refused by the repository (#614)", async () => {
    const leagues = repository({
      create: async () => Promise.reject(new UseCaseError("COMPETITION_FINISHED")),
    });

    expect(
      await codeOf(createLeague({ leagues }).execute({ name: "Potes", competitionSlugs: ["old"] })),
    ).toBe("COMPETITION_FINISHED");
  });
});

describe("joinLeague", () => {
  it("joins with a code typed in lower case with spaces", async () => {
    let asked = "";
    const leagues = repository({
      join: async (code) => {
        asked = code;
        return { outcome: "joined", leagueId: "l1" };
      },
    });

    expect(await joinLeague({ leagues }).execute({ code: "k7m 2qx" })).toBe("l1");
    expect(asked).toBe("K7M2QX");
  });

  it("refuses a code that cannot exist without asking the database", async () => {
    const leagues = repository({
      join: async () => Promise.reject(new Error("should not be called")),
    });

    expect(await codeOf(joinLeague({ leagues }).execute({ code: "OOO000" }))).toBe(
      "LEAGUE_CODE_UNKNOWN",
    );
  });

  it.each([
    ["unknown_code", "LEAGUE_CODE_UNKNOWN"],
    ["full", "LEAGUE_FULL"],
    ["nothing_left", "LEAGUE_NOTHING_LEFT"],
  ] as const)("turns %s into %s", async (outcome, code) => {
    const leagues = repository({ join: async () => ({ outcome }) });

    expect(await codeOf(joinLeague({ leagues }).execute({ code: "K7M2QX" }))).toBe(code);
  });

  it("tells a member he is already in the league", async () => {
    const leagues = repository({
      join: async () => ({ outcome: "already_member", leagueId: "l1" }),
    });

    expect(await codeOf(joinLeague({ leagues }).execute({ code: "K7M2QX" }))).toBe(
      "ALREADY_MEMBER",
    );
  });
});

describe("listMyLeagues", () => {
  it("lists the player's leagues by name", async () => {
    const leagues = repository({
      listMine: async () => [league("2", "Zèbres"), league("1", "athlé club")],
    });

    expect((await listMyLeagues({ leagues }).execute()).map((l) => l.name)).toEqual([
      "athlé club",
      "Zèbres",
    ]);
  });
});

describe("getLeague", () => {
  it("gives a member the league and its members", async () => {
    const leagues = repository({
      listMine: async () => [league("l1", "Club")],
      members: async () => [
        { userId: "me", pseudo: "Moi", outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" } },
      ],
    });

    const found = await getLeague({ leagues }).execute({ leagueId: "l1" });

    expect(found.members).toHaveLength(1);
  });

  it("refuses a non member with LEAGUE_NOT_FOUND", async () => {
    expect(await codeOf(getLeague({ leagues: repository() }).execute({ leagueId: "l1" }))).toBe(
      "LEAGUE_NOT_FOUND",
    );
  });
});

describe("leaveLeague and handOverLeague", () => {
  it("asks the owner to hand the league over first", async () => {
    const leagues = repository({ leave: async () => "must_hand_over" });

    expect(await codeOf(leaveLeague({ leagues }).execute({ leagueId: "l1" }))).toBe(
      "LEAGUE_OWNER_MUST_HAND_OVER",
    );
  });

  it("keeps the creator of the official league in it", async () => {
    const leagues = repository({ leave: async () => "official" });

    expect(await codeOf(leaveLeague({ leagues }).execute({ leagueId: "l1" }))).toBe(
      "LEAGUE_OFFICIAL",
    );
  });

  it.each([
    ["not_owner", "NOT_LEAGUE_OWNER"],
    ["unknown_member", "LEAGUE_MEMBER_UNKNOWN"],
  ] as const)("turns a refused hand-over (%s) into %s", async (outcome, code) => {
    const leagues = repository({ handOver: async () => outcome });

    expect(
      await codeOf(handOverLeague({ leagues }).execute({ leagueId: "l1", newOwnerId: "x" })),
    ).toBe(code);
  });
});

describe("addLeagueCompetition", () => {
  it("adds a coming competition to the league of its creator", async () => {
    const asked: [string, string][] = [];
    const leagues = repository({
      addCompetition: async (leagueId, slug) => {
        asked.push([leagueId, slug]);
        return "added";
      },
    });

    await addLeagueCompetition({ leagues }).execute({ leagueId: "l1", competitionSlug: "euro" });

    expect(asked).toEqual([["l1", "euro"]]);
  });

  it.each([
    ["not_owner", "NOT_LEAGUE_OWNER"],
    ["unknown", "COMPETITION_NOT_FOUND"],
    ["finished", "COMPETITION_FINISHED"],
  ] as const)("turns %s into %s", async (outcome, code) => {
    const leagues = repository({ addCompetition: async () => outcome });

    expect(
      await codeOf(
        addLeagueCompetition({ leagues }).execute({ leagueId: "l1", competitionSlug: "x" }),
      ),
    ).toBe(code);
  });
});

describe("public leagues", () => {
  it("creates a public league, joined without a code", async () => {
    const leagues = repository();

    await createLeague({ leagues }).execute({
      name: "Les Gazelles",
      competitionSlugs: ["c"],
      isPublic: true,
    });

    expect(leagues.publics).toEqual([true]);
  });

  it("refuses a banned name for a public league with LEAGUE_NAME_BANNED", async () => {
    const leagues = repository();

    expect(
      await codeOf(
        createLeague({ leagues }).execute({
          name: "Ligue officielle",
          competitionSlugs: [],
          isPublic: true,
        }),
      ),
    ).toBe("LEAGUE_NAME_BANNED");
    expect(leagues.created).toEqual([]);
  });

  it("lists the public leagues the player is not in yet, the biggest first", async () => {
    const leagues = repository({
      listMine: async () => [league("mine", "Mienne")],
      listPublic: async () => [
        {
          id: "small",
          name: "Petite",
          memberCount: 2,
          competitionSlugs: [],
          createdAt: "2026-11-01T00:00:00.000Z",
        },
        {
          id: "mine",
          name: "Mienne",
          memberCount: 9,
          competitionSlugs: [],
          createdAt: "2026-11-01T00:00:00.000Z",
        },
        {
          id: "big",
          name: "Grande",
          memberCount: 40,
          competitionSlugs: ["c"],
          createdAt: "2026-11-01T00:00:00.000Z",
        },
      ],
    });

    const listed = await listPublicLeagues({ leagues }).execute();

    expect(listed.map((l) => l.id)).toEqual(["big", "small"]);
  });

  it.each([
    ["full", "LEAGUE_FULL"],
    ["unknown_code", "LEAGUE_NOT_FOUND"],
  ] as const)("turns %s into %s when joining a public league", async (outcome, code) => {
    const leagues = repository({ joinPublic: async () => ({ outcome }) });

    expect(await codeOf(joinPublicLeague({ leagues }).execute({ leagueId: "x" }))).toBe(code);
  });

  it("takes a player already in the public league to it", async () => {
    const leagues = repository({
      joinPublic: async (id) => ({ outcome: "already_member", leagueId: id }),
    });

    expect(await joinPublicLeague({ leagues }).execute({ leagueId: "x" })).toBe("x");
  });
});

describe("a league with nothing left to predict (#1202)", () => {
  it("refuses a newcomer who taps « Rejoindre » on a public league with nothing left to predict", async () => {
    // Given a public league whose events are all locked
    const leagues = repository({ joinPublic: async () => ({ outcome: "nothing_left" }) });

    // When a newcomer joins it, then they are refused
    expect(await codeOf(joinPublicLeague({ leagues }).execute({ leagueId: "x" }))).toBe(
      "LEAGUE_NOTHING_LEFT",
    );
  });

  it("tells the invite page whether the league is open, closed or already the player's", async () => {
    let asked = "";
    const leagues = repository({
      inviteStatus: async (code) => {
        asked = code;
        return "nothing_left";
      },
    });

    expect(await leagueInvite({ leagues }).execute({ code: "k7m 2qx" })).toBe("nothing_left");
    expect(asked).toBe("K7M2QX");
  });

  it("says a code that cannot exist is unknown without asking the database", async () => {
    const leagues = repository({
      inviteStatus: async () => Promise.reject(new Error("should not be called")),
    });

    expect(await leagueInvite({ leagues }).execute({ code: "OOO000" })).toBe("unknown");
  });

  it("shows the jokers of the league behind a code before joining it (#2043)", async () => {
    let asked = "";
    const leagues = repository({
      inviteJokers: async (code) => {
        asked = code;
        return ["double", "spy"];
      },
    });

    expect(await leagueInviteJokers({ leagues }).execute({ code: "k7m 2qx" })).toEqual([
      "double",
      "spy",
    ]);
    expect(asked).toBe("K7M2QX");
  });

  it("shows no joker for a code that cannot exist, without asking the database (#2043)", async () => {
    const leagues = repository({
      inviteJokers: async () => Promise.reject(new Error("should not be called")),
    });

    expect(await leagueInviteJokers({ leagues }).execute({ code: "OOO000" })).toBeNull();
  });
});

describe("reportLeague", () => {
  it("reports a public league, and refuses an unknown one with LEAGUE_NOT_FOUND", async () => {
    const reported: string[] = [];
    const leagues = repository({
      report: async (id) => {
        if (id === "nope") return "unknown";
        reported.push(id);
        return "reported";
      },
    });

    await reportLeague({ leagues }).execute({ leagueId: "pub" });

    expect(reported).toEqual(["pub"]);
    expect(await codeOf(reportLeague({ leagues }).execute({ leagueId: "nope" }))).toBe(
      "LEAGUE_NOT_FOUND",
    );
  });
});

describe("reporting leagues, beyond 20 reports in a day", () => {
  it("refuses with REPORT_LIMIT", async () => {
    const leagues = repository({ report: async () => "too_many" });
    expect(await codeOf(reportLeague({ leagues }).execute({ leagueId: "pub" }))).toBe(
      "REPORT_LIMIT",
    );
  });
});

describe("joining with a code, too many wrong codes", () => {
  it("refuses with LEAGUE_TOO_MANY_ATTEMPTS", async () => {
    const leagues = repository({ join: async () => ({ outcome: "too_many" }) });

    expect(await codeOf(joinLeague({ leagues }).execute({ code: "K7M2QX" }))).toBe(
      "LEAGUE_TOO_MANY_ATTEMPTS",
    );
  });
});

describe("addLeagueFamily (#613)", () => {
  it("adds a family to the league of its creator", async () => {
    const asked: [string, string][] = [];
    const leagues = repository({
      addFamily: async (leagueId, family) => {
        asked.push([leagueId, family]);
        return "added";
      },
    });
    await addLeagueFamily({ leagues }).execute({ leagueId: "l1", family: "throws" });
    expect(asked).toEqual([["l1", "throws"]]);
  });

  it("refuses an unknown family with LEAGUE_FAMILY_INVALID", async () => {
    const leagues = repository();
    expect(
      await codeOf(addLeagueFamily({ leagues }).execute({ leagueId: "l1", family: "curling" })),
    ).toBe("LEAGUE_FAMILY_INVALID");
  });

  it.each([
    ["not_owner", "NOT_LEAGUE_OWNER"],
    ["all_events", "LEAGUE_ALL_EVENTS"],
  ] as const)("turns %s into %s", async (outcome, code) => {
    const leagues = repository({ addFamily: async () => outcome });
    expect(
      await codeOf(addLeagueFamily({ leagues }).execute({ leagueId: "l1", family: "throws" })),
    ).toBe(code);
  });
});

describe("departures from a league (#1202)", () => {
  it("lets the creator remove a member, and tells a player who is not the creator", async () => {
    // given the creator and a member of the league
    const asked: string[] = [];
    const leagues = repository({
      removeMember: async (leagueId, userId) => {
        asked.push(`${leagueId}:${userId}`);
        return "removed";
      },
    });
    // when the creator removes Bob, then the repository is asked once
    await removeLeagueMember({ leagues }).execute({ leagueId: "l1", userId: "bob" });
    expect(asked).toEqual(["l1:bob"]);
  });

  it.each([
    ["not_owner", "NOT_LEAGUE_OWNER"],
    ["unknown_member", "LEAGUE_MEMBER_UNKNOWN"],
    ["owner", "LEAGUE_OWNER_MUST_HAND_OVER"],
  ] as const)("turns a removal answered %s into %s", async (outcome, code) => {
    const leagues = repository({ removeMember: async () => outcome });

    expect(
      await codeOf(removeLeagueMember({ leagues }).execute({ leagueId: "l1", userId: "x" })),
    ).toBe(code);
  });

  it("gives the creator a new invite code, and refuses anyone else", async () => {
    expect(await changeLeagueCode({ leagues: repository() }).execute({ leagueId: "l1" })).toBe(
      "N3WC0D",
    );
    const leagues = repository({ changeCode: async () => ({ outcome: "not_owner" }) });
    expect(await codeOf(changeLeagueCode({ leagues }).execute({ leagueId: "l1" }))).toBe(
      "NOT_LEAGUE_OWNER",
    );
  });

  it("lets the admin close and reopen a league, and says why not", async () => {
    await closeLeague({ leagues: repository() }).execute({ leagueId: "l1" });
    await reopenLeague({ leagues: repository() }).execute({ leagueId: "l1" });
    const busy = repository({ closeLeague: async () => "in_progress" });
    expect(await codeOf(closeLeague({ leagues: busy }).execute({ leagueId: "l1" }))).toBe(
      "LEAGUE_IN_PROGRESS",
    );
    const member = repository({
      closeLeague: async () => "not_owner",
      reopenLeague: async () => "not_owner",
    });
    expect(await codeOf(closeLeague({ leagues: member }).execute({ leagueId: "l1" }))).toBe(
      "NOT_LEAGUE_OWNER",
    );
    expect(await codeOf(reopenLeague({ leagues: member }).execute({ leagueId: "l1" }))).toBe(
      "NOT_LEAGUE_OWNER",
    );
  });

  it("lists the leagues left, the latest first, and lets the player come back to one", async () => {
    const leagues = repository({
      listLeft: async () => [
        { id: "a", name: "Avant", leftAt: "2026-11-10T10:00:00.000Z" },
        { id: "b", name: "Hier", leftAt: "2026-11-28T10:00:00.000Z" },
      ],
    });

    expect((await listLeftLeagues({ leagues }).execute()).map((l) => l.id)).toEqual(["b", "a"]);
    expect(await rejoinLeague({ leagues }).execute({ leagueId: "a" })).toBe("a");
  });

  it.each([
    ["unknown_code", "LEAGUE_NOT_FOUND"],
    ["full", "LEAGUE_FULL"],
    ["nothing_left", "LEAGUE_NOTHING_LEFT"],
  ] as const)("refuses to come back when the league answers %s", async (outcome, code) => {
    const leagues = repository({ rejoin: async () => ({ outcome }) });

    expect(await codeOf(rejoinLeague({ leagues }).execute({ leagueId: "a" }))).toBe(code);
  });
});

describe("listPredictionLeagues (#1447)", () => {
  it("tells in which of my leagues each prediction counts: competition counted and prediction added", async () => {
    // given three leagues of mine on Paris, one of them where I did not add the 100 m
    const mine = [
      { ...league("here", "Ici"), competitionSlugs: ["paris"] },
      { ...league("friends", "Potes"), competitionSlugs: ["paris"] },
      { ...league("office", "Bureau"), competitionSlugs: ["paris"] },
      { ...league("rome", "Rome"), competitionSlugs: ["rome"] },
    ];
    const counted: Record<string, string[]> = {
      here: ["100m", "200m"],
      friends: ["100m"],
      office: ["200m"],
      rome: ["100m"],
    };
    const leagues = repository({
      listMine: async () => mine,
      members: async (id) => [
        {
          userId: "me",
          pseudo: "ME",
          outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
          countedEvents: counted[id],
        },
        {
          userId: "ana",
          pseudo: "ANA",
          outfit: { ...DEFAULT_OUTFIT, number: 8, color: "blue" },
          countedEvents: [],
        },
      ],
    });
    // when the leagues of my podiums are read
    const where = await listPredictionLeagues({ leagues }).execute({
      userId: "me",
      events: [
        { id: "100m", competitionSlug: "paris" },
        { id: "200m", competitionSlug: "paris" },
      ],
    });
    // then each podium lists the leagues it counts in, never one without the competition
    expect(where).toEqual({ "100m": ["here", "friends"], "200m": ["here", "office"] });
  });

  it("reads no member list when there is no podium to tell about", async () => {
    let read = 0;
    const leagues = repository({
      listMine: async () => [league("here", "Ici")],
      members: async () => {
        read += 1;
        return [];
      },
    });
    expect(await listPredictionLeagues({ leagues }).execute({ userId: "me", events: [] })).toEqual(
      {},
    );
    expect(read).toBe(0);
  });
});

describe("readMyLeagues", () => {
  it("tells no league (empty list) from unreadable leagues (error)", async () => {
    const none = repository({ listMine: async () => [] });
    const broken = repository({
      listMine: async () => {
        throw new UseCaseError("LEAGUES_UNAVAILABLE");
      },
    });

    expect(await readMyLeagues({ leagues: none })).toEqual([]);
    expect(await readMyLeagues({ leagues: broken })).toBe("error");
  });

  it("rethrows what is not a use case error", async () => {
    const crashing = repository({
      listMine: async () => {
        throw new Error("boom");
      },
    });

    await expect(readMyLeagues({ leagues: crashing })).rejects.toThrow("boom");
  });
});
