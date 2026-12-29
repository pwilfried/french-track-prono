import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import {
  changeManagerLeagueJokers,
  checkManagerInvite,
  createManagerLeague,
  getManagerLeague,
  joinManagerLeague,
  joinPublicManagerLeague,
  launchManagerMercato,
  leaveManagerLeague,
  deleteManagerLeague,
  listMyManagerLeagues,
  participantLookup,
  setManagerCompetitions,
  setManagerMercato,
  type JoinOutcome,
  type ManagerInvite,
  type ManagerLeague,
  type ManagerLeagueFile,
  type ManagerLeagueRepository,
  type MercatoSettings,
} from "./manager-leagues";

function repository(
  leagues: ManagerLeague[] = [],
  joinAnswer: JoinOutcome = { outcome: "unknown" },
  invite: ManagerInvite = { status: "unknown", season: null },
) {
  const codes: string[] = [];
  const saved: string[][] = [];
  const created: {
    name: string;
    isPublic: boolean;
    competitionIds: string[];
    players: number;
    jokers: string[] | null;
  }[] = [];
  const repo: ManagerLeagueRepository = {
    availableCompetitions: async () => [],
    create: async (name, isPublic, competitionIds, players, jokers) => {
      created.push({ name, isPublic, competitionIds, players, jokers: jokers ?? null });
      return { id: "league-1" };
    },
    listMine: async () => leagues,
    find: async () => null,
    join: async (code) => {
      codes.push(code);
      return joinAnswer;
    },
    joinPublic: async () => joinAnswer,
    inviteStatus: async (code) => {
      codes.push(code);
      return invite;
    },
    listPublic: async () => [],
    setCompetitions: async () => "set",
    setMercato: async () => "set",
    launchMercato: async () => "launched",
    leave: async () => "left",
    remove: async () => "deleted",
    setJokers: async (_, jokers) => {
      saved.push(jokers);
      return "set";
    },
    newJokers: async () => [],
  };
  return { repo, created, codes, saved };
}

const six = ["c1", "c2", "c3", "c4", "c5", "c6"];

describe("changeManagerLeagueJokers", () => {
  it("saves the 5 jokers the creator picked again, in catalogue order", async () => {
    const { repo, saved } = repository();

    await changeManagerLeagueJokers({ managerLeagues: repo }).execute({
      leagueId: "league-1",
      jokers: ["scout", "captain", "coaching", "false_start", "personal_best"],
    });

    expect(saved).toEqual([["captain", "false_start", "coaching", "personal_best", "scout"]]);
  });

  it("refuses a sixth card before asking the database", async () => {
    const { repo, saved } = repository();

    await expect(
      changeManagerLeagueJokers({ managerLeagues: repo }).execute({
        leagueId: "league-1",
        jokers: ["scout", "captain", "coaching", "false_start", "personal_best", "home_advantage"],
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_JOKERS_INVALID"));
    expect(saved).toEqual([]);
  });

  it("sends fewer than 5 cards: the database knows how many are left (#2549)", async () => {
    const { repo, saved } = repository();

    await changeManagerLeagueJokers({ managerLeagues: repo }).execute({
      leagueId: "league-1",
      jokers: ["scout", "captain"],
    });

    expect(saved).toEqual([["captain", "scout"]]);
  });

  it.each([
    ["not_owner", "NOT_LEAGUE_OWNER"],
    ["frozen", "MANAGER_JOKERS_FROZEN"],
    ["jokers_refused", "LEAGUE_JOKERS_INVALID"],
  ] as const)("tells why the database refused (%s)", async (outcome, code) => {
    const { repo } = repository();
    repo.setJokers = async () => outcome;

    await expect(
      changeManagerLeagueJokers({ managerLeagues: repo }).execute({
        leagueId: "league-1",
        jokers: ["scout", "captain", "coaching", "false_start", "personal_best"],
      }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});

describe("createManagerLeague", () => {
  it("creates a private league with the name as typed, spaces tidied", async () => {
    const { repo, created } = repository();

    const league = await createManagerLeague({ managerLeagues: repo }).execute({
      name: "  Les   Lanceurs ",
      isPublic: false,
      players: 4,
      competitionIds: six,
    });

    expect(league).toEqual({ id: "league-1" });
    expect(created).toEqual([
      { name: "Les Lanceurs", isPublic: false, competitionIds: six, players: 4, jokers: null },
    ]);
  });

  it("creates a private league with the 5 jokers its creator chose, in catalogue order", async () => {
    // Given a creator who changed the proposed selection
    const { repo, created } = repository();
    // When they create the league
    await createManagerLeague({ managerLeagues: repo }).execute({
      name: "Les Lanceurs",
      isPublic: false,
      players: 4,
      competitionIds: six,
      jokers: ["scout", "captain", "coaching", "false_start", "personal_best"],
    });
    // Then the league is created with those 5
    expect(created[0]?.jokers).toEqual([
      "captain",
      "false_start",
      "coaching",
      "personal_best",
      "scout",
    ]);
  });

  it.each([
    [
      "six cards",
      ["captain", "coaching", "scout", "false_start", "personal_best", "home_advantage"],
    ],
    ["a card twice", ["captain", "captain", "scout", "false_start", "coaching"]],
    ["a joker of the predictions", ["captain", "double", "scout", "false_start", "coaching"]],
  ])("refuses a private league with %s, before asking the database", async (_, jokers) => {
    const { repo, created } = repository();

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "Les Lanceurs",
        isPublic: false,
        players: 4,
        competitionIds: six,
        jokers,
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_JOKERS_INVALID"));
    expect(created).toEqual([]);
  });

  it("creates a public league without sending jokers: it gets its fixed set", async () => {
    const { repo, created } = repository();

    await createManagerLeague({ managerLeagues: repo }).execute({
      name: "Les Lanceurs",
      isPublic: true,
      players: 4,
      competitionIds: six,
      jokers: ["captain", "coaching", "extended_bench", "home_advantage", "express_transfer"],
    });

    expect(created[0]).toMatchObject({ isPublic: true, jokers: null });
  });

  it("says the jokers are refused when the database refuses one (turned off)", async () => {
    const { repo } = repository();
    repo.create = async () => "jokers_refused";

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "Les Lanceurs",
        isPublic: false,
        players: 4,
        competitionIds: six,
        jokers: ["captain", "coaching", "scout", "false_start", "personal_best"],
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_JOKERS_INVALID"));
  });

  it("creates a league on the competitions chosen, each once", async () => {
    // Given 6 competitions, one of them ticked twice
    const { repo, created } = repository();
    // When the player creates the league
    await createManagerLeague({ managerLeagues: repo }).execute({
      name: "Les Sauteurs",
      isPublic: true,
      players: 4,
      competitionIds: [...six, "c1"],
    });
    // Then each competition is kept once
    expect(created[0]?.competitionIds).toEqual(six);
  });

  it("creates a league of 4 players on 3 competitions, the minimum is N − 1", async () => {
    const { repo, created } = repository();

    await createManagerLeague({ managerLeagues: repo }).execute({
      name: "Les Sauteurs",
      isPublic: true,
      players: 4,
      competitionIds: six.slice(0, 3),
    });

    expect(created[0]).toMatchObject({ players: 4, competitionIds: six.slice(0, 3) });
  });

  it("refuses 6 players over 4 competitions, fewer than N − 1", async () => {
    const { repo, created } = repository();

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "Les Sauteurs",
        isPublic: true,
        players: 6,
        competitionIds: six.slice(0, 4),
      }),
    ).rejects.toEqual(new UseCaseError("MANAGER_COMPETITIONS_TOO_FEW"));
    expect(created).toEqual([]);
  });

  it.each([5, 12, 0])("refuses %i players, not a choice", async (players) => {
    const { repo, created } = repository();

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "Les Sauteurs",
        isPublic: true,
        players,
        competitionIds: six,
      }),
    ).rejects.toEqual(new UseCaseError("MANAGER_PLAYERS_INVALID"));
    expect(created).toEqual([]);
  });

  it("refuses competitions the database does not offer", async () => {
    const { repo } = repository();
    repo.create = async () => "competitions_refused";

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "Les Sauteurs",
        isPublic: true,
        players: 4,
        competitionIds: six,
      }),
    ).rejects.toEqual(new UseCaseError("MANAGER_COMPETITIONS_REFUSED"));
  });

  it("refuses a banned word even in a private league", async () => {
    const { repo, created } = repository();

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "Ligue FFA officielle",
        isPublic: false,
        players: 4,
        competitionIds: six,
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NAME_BANNED"));
    expect(created).toEqual([]);
  });

  it("refuses a name of one letter", async () => {
    const { repo } = repository();

    await expect(
      createManagerLeague({ managerLeagues: repo }).execute({
        name: "A",
        isPublic: true,
        players: 4,
        competitionIds: six,
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NAME_INVALID"));
  });
});

describe("listMyManagerLeagues", () => {
  it("lists the player's leagues by name", async () => {
    const league = (name: string): ManagerLeague => ({
      id: name,
      name,
      isPublic: false,
      inviteCode: "ABC234",
      ownerId: "u1",
      memberCount: 1,
      target: 4,
    });
    const { repo } = repository([league("Zèbres"), league("Antilopes")]);

    const names = (await listMyManagerLeagues({ managerLeagues: repo }).execute()).map(
      (l) => l.name,
    );

    expect(names).toEqual(["Antilopes", "Zèbres"]);
  });
});

describe("getManagerLeague", () => {
  it("answers LEAGUE_NOT_FOUND for a league the player is not in", async () => {
    const { repo } = repository();

    await expect(getManagerLeague({ managerLeagues: repo }).execute({ id: "x" })).rejects.toEqual(
      new UseCaseError("LEAGUE_NOT_FOUND"),
    );
  });
});

describe("joinManagerLeague", () => {
  it("joins with a code typed in lower case with a space", async () => {
    const { repo, codes } = repository([], { outcome: "joined", leagueId: "league-1" });

    const id = await joinManagerLeague({ managerLeagues: repo }).execute({ code: "k7m 2qx" });

    expect(id).toBe("league-1");
    expect(codes).toEqual(["K7M2QX"]);
  });

  it("answers LEAGUE_CODE_UNKNOWN without asking for a code that cannot exist", async () => {
    const { repo, codes } = repository();

    await expect(
      joinManagerLeague({ managerLeagues: repo }).execute({ code: "OOOOOO" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_CODE_UNKNOWN"));
    expect(codes).toEqual([]);
  });

  it.each([
    ["full", "MANAGER_LEAGUE_FULL"],
    ["mercato_open", "MERCATO_OPEN"],
    ["too_many", "LEAGUE_TOO_MANY_ATTEMPTS"],
    ["unknown", "LEAGUE_CODE_UNKNOWN"],
  ] as const)("turns %s into %s", async (outcome, code) => {
    const { repo } = repository([], { outcome });

    await expect(
      joinManagerLeague({ managerLeagues: repo }).execute({ code: "K7M2QX" }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});

describe("joinPublicManagerLeague", () => {
  it("answers LEAGUE_NOT_FOUND for a league that is not public", async () => {
    const { repo } = repository();

    await expect(
      joinPublicManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });

  it("refuses a league full at its target with MANAGER_LEAGUE_FULL", async () => {
    const { repo } = repository([], { outcome: "full" });

    await expect(
      joinPublicManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" }),
    ).rejects.toEqual(new UseCaseError("MANAGER_LEAGUE_FULL"));
  });
});

describe("checkManagerInvite", () => {
  const season = { players: 6, legs: 1, duelDays: 5, bonusDays: 4 } as const;

  it.each(["open", "full", "mercato_open", "unknown"] as const)(
    "tells an invited player that the league is %s, and its format, with the code as typed",
    async (status) => {
      const { repo, codes } = repository([], undefined, { status, season });

      expect(
        await checkManagerInvite({ managerLeagues: repo }).execute({ code: "k7m 2qx" }),
      ).toEqual({ status, season });
      expect(codes).toEqual(["K7M2QX"]);
    },
  );

  it("answers unknown without asking for a code that cannot exist", async () => {
    const { repo, codes } = repository([], undefined, { status: "open", season });

    expect(await checkManagerInvite({ managerLeagues: repo }).execute({ code: "OOOOOO" })).toEqual({
      status: "unknown",
      season: null,
    });
    expect(codes).toEqual([]);
  });
});

/** Competitions whose first events are `days` after 2027-01-01 08:00 UTC, one a week by default. */
const competitionsFrom = (days: number[]) =>
  days.map((d, i) => ({
    id: `c${i + 1}`,
    name: `Meeting ${i + 1}`,
    firstEventAt: new Date(Date.parse("2027-01-01T08:00:00.000Z") + d * 86_400_000).toISOString(),
    city: null,
    scope: "international" as const,
    venue: "outdoor" as const,
    level: null,
  }));
const weekly = (n: number) => competitionsFrom(Array.from({ length: n }, (_, i) => 10 + 7 * i));

/** A league of `members` players created by u1, its mercato waiting for `target`. */
function mercatoRepository(
  members: number,
  target = 4,
  openedAt: string | null = null,
  competitions = weekly(6),
) {
  const league = {
    id: "league-1",
    name: "Les Lanceurs",
    isPublic: false,
    inviteCode: "ABC234",
    ownerId: "u1",
    memberCount: members,
    competitions,
    participants: [],
    rules: { rounds: { firstHours: 24, longRounds: 1, nextHours: 24 } },
    mercato: { target, startsAt: null, openedAt, roundMode: "auto", legs: null },
  } as unknown as ManagerLeagueFile;
  const settings: MercatoSettings[] = [];
  const chosen: string[][] = [];
  const launched: string[] = [];
  const repo: ManagerLeagueRepository = {
    ...repository().repo,
    find: async () => league,
    setCompetitions: async (_, ids, players) => {
      chosen.push(ids);
      league.competitions = competitions.filter((c) => ids.includes(c.id));
      league.mercato.target = players;
      return "set";
    },
    setMercato: async (_, s) => {
      settings.push(s);
      return "set";
    },
    launchMercato: async (id) => {
      launched.push(id);
      return "launched";
    },
  };
  return { repo, settings, chosen, launched };
}

const now = "2027-01-01T08:00:00.000Z";

describe("setManagerCompetitions", () => {
  const change = (input: { players: number; competitionIds: string[] }) => ({
    id: "league-1",
    now,
    ...input,
  });

  it("lets the creator choose 6 players over 10 competitions while 3 are in", async () => {
    // Given a league of 3 players
    const { repo, chosen } = mercatoRepository(3, 4, null, weekly(10));
    const ten = weekly(10).map((c) => c.id);
    // When its creator chooses 6 players over 10 competitions
    await setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
      change({ players: 6, competitionIds: ten }),
    );
    // Then they are kept
    expect(chosen).toEqual([ten]);
  });

  it("tells the creator the league went to a single round when they removed a competition", async () => {
    // Given 4 players over 6 competitions: a home-and-away
    const { repo } = mercatoRepository(2, 4, null, weekly(6));
    // When the creator removes one
    const outcome = await setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
      change({ players: 4, competitionIds: six.slice(0, 5) }),
    );
    // Then the league plays a single round, and the creator is told
    expect(outcome).toEqual({ toSingleRound: true });
  });

  it("tells nothing when the format stays", async () => {
    const { repo } = mercatoRepository(2, 4, null, weekly(10));

    const outcome = await setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
      change({ players: 4, competitionIds: weekly(9).map((c) => c.id) }),
    );

    expect(outcome).toEqual({ toSingleRound: false });
  });

  it("never sets fewer players than those already in", async () => {
    const { repo, chosen } = mercatoRepository(5, 6, null, weekly(10));

    await expect(
      setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
        change({ players: 4, competitionIds: six }),
      ),
    ).rejects.toEqual(new UseCaseError("MANAGER_COMPETITIONS_UNDER_PLAYERS"));
    expect(chosen).toEqual([]);
  });

  it("refuses fewer than N − 1 competitions", async () => {
    const { repo } = mercatoRepository(1);

    await expect(
      setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
        change({ players: 8, competitionIds: six }),
      ),
    ).rejects.toEqual(new UseCaseError("MANAGER_COMPETITIONS_TOO_FEW"));
  });

  it("leaves out a competition of the league that has started, without blocking the creator", async () => {
    // Given a league whose first competition started yesterday
    const { repo, chosen } = mercatoRepository(2, 4, null, competitionsFrom([-1, 10, 17, 24]));
    // When its creator saves the four, the started one still ticked
    await setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
      change({ players: 4, competitionIds: ["c1", "c2", "c3", "c4"] }),
    );
    // Then the other three are kept
    expect(chosen).toEqual([["c2", "c3", "c4"]]);
  });

  it("does not count a started competition toward the N − 1", async () => {
    const { repo, chosen } = mercatoRepository(2, 4, null, competitionsFrom([-1, 10, 17]));

    await expect(
      setManagerCompetitions({ managerLeagues: repo, userId: "u1" }).execute(
        change({ players: 4, competitionIds: ["c1", "c2", "c3"] }),
      ),
    ).rejects.toEqual(new UseCaseError("MANAGER_COMPETITIONS_TOO_FEW"));
    expect(chosen).toEqual([]);
  });

  it("does not let another participant change them", async () => {
    const { repo } = mercatoRepository(3);

    await expect(
      setManagerCompetitions({ managerLeagues: repo, userId: "u2" }).execute(
        change({ players: 4, competitionIds: six }),
      ),
    ).rejects.toEqual(new UseCaseError("NOT_LEAGUE_OWNER"));
  });
});

describe("setManagerMercato", () => {
  it("lets the creator set rounds of 48 then 12 hours and a start", async () => {
    // Given a league of 3 players
    const { repo, settings } = mercatoRepository(3);
    // When its creator sets its mercato
    await setManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
      id: "league-1",
      startsAt: "2027-01-10T19:00:00.000Z",
      rounds: { mode: "custom", firstHours: 48, nextHours: 12 },
    });
    // Then the settings are kept
    expect(settings).toEqual([
      {
        startsAt: "2027-01-10T19:00:00.000Z",
        rounds: { mode: "custom", firstHours: 48, nextHours: 12 },
      },
    ]);
  });

  it("refuses rounds of 36 hours", async () => {
    const { repo, settings } = mercatoRepository(5, 6);

    await expect(
      setManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
        id: "league-1",
        startsAt: null,
        rounds: { mode: "custom", firstHours: 36, nextHours: 24 },
      }),
    ).rejects.toEqual(new UseCaseError("MERCATO_ROUNDS_INVALID"));
    expect(settings).toEqual([]);
  });

  it("does not let another participant set the mercato", async () => {
    const { repo } = mercatoRepository(3);

    await expect(
      setManagerMercato({ managerLeagues: repo, userId: "u2" }).execute({
        id: "league-1",
        startsAt: null,
        rounds: { mode: "auto" },
      }),
    ).rejects.toEqual(new UseCaseError("NOT_LEAGUE_OWNER"));
  });

  it("does not set a mercato already open", async () => {
    const { repo } = mercatoRepository(4, 4, "2027-01-01T08:00:00.000Z");

    await expect(
      setManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
        id: "league-1",
        startsAt: null,
        rounds: { mode: "auto" },
      }),
    ).rejects.toEqual(new UseCaseError("MERCATO_OPEN"));
  });
});

describe("launchManagerMercato", () => {
  it("launches the mercato once the 4 players are in", async () => {
    // Given a league of 4 players waiting for 4, its 6 competitions well after the mercato
    const { repo, launched } = mercatoRepository(4);
    // When its creator launches the mercato
    await launchManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
      id: "league-1",
      now,
    });
    // Then it opens
    expect(launched).toEqual(["league-1"]);
  });

  it("waits while a player is missing", async () => {
    const { repo, launched } = mercatoRepository(3);

    await expect(
      launchManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
        id: "league-1",
        now,
      }),
    ).rejects.toEqual(new UseCaseError("MERCATO_PLAYERS_MISSING"));
    expect(launched).toEqual([]);
  });

  it("refuses to launch when the first round would end after the first competition of 6", async () => {
    // Given 6 competitions, the first one 12 hours away: the first round of 24 hours ends after it
    const { repo, launched } = mercatoRepository(4, 4, null, competitionsFrom([0.5, 10, 17]));
    // When its creator launches the mercato, then it is refused
    await expect(
      launchManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
        id: "league-1",
        now,
      }),
    ).rejects.toEqual(new UseCaseError("MERCATO_COMPETITIONS_MISSING"));
    expect(launched).toEqual([]);
  });

  it("launches when a competition left over replaces the one the mercato misses", async () => {
    const { repo, launched } = mercatoRepository(4, 4, null, competitionsFrom([0.5, 10, 17, 24]));

    await launchManagerMercato({ managerLeagues: repo, userId: "u1" }).execute({
      id: "league-1",
      now,
    });
    expect(launched).toEqual(["league-1"]);
  });

  it("does not let another participant launch it", async () => {
    const { repo } = mercatoRepository(4);

    await expect(
      launchManagerMercato({ managerLeagues: repo, userId: "u2" }).execute({
        id: "league-1",
        now,
      }),
    ).rejects.toEqual(new UseCaseError("NOT_LEAGUE_OWNER"));
  });
});

describe("leaveManagerLeague", () => {
  function leaving(answer: "left" | "owner" | "mercato_open") {
    const left: string[] = [];
    const { repo } = repository();
    repo.leave = async (id) => {
      left.push(id);
      return answer;
    };
    return { repo, left };
  }

  it("lets a participant leave a league whose mercato has not started", async () => {
    const { repo, left } = leaving("left");

    await leaveManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" });

    expect(left).toEqual(["league-1"]);
  });

  it("refuses to let a participant leave once the mercato has started", async () => {
    const { repo } = leaving("mercato_open");

    await expect(
      leaveManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" }),
    ).rejects.toEqual(new UseCaseError("MANAGER_LEAVE_MERCATO_OPEN"));
  });

  it("refuses to let the creator leave: they delete the league instead", async () => {
    const { repo } = leaving("owner");

    await expect(
      leaveManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" }),
    ).rejects.toEqual(new UseCaseError("MANAGER_OWNER_CANNOT_LEAVE"));
  });
});

describe("deleteManagerLeague", () => {
  function deleting(answer: "deleted" | "not_owner" | "mercato_open") {
    const deleted: string[] = [];
    const { repo } = repository();
    repo.remove = async (id) => {
      deleted.push(id);
      return answer;
    };
    return { repo, deleted };
  }

  it("lets the creator delete a league whose mercato has not started", async () => {
    const { repo, deleted } = deleting("deleted");

    await deleteManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" });

    expect(deleted).toEqual(["league-1"]);
  });

  it("refuses to delete a league once its mercato has started", async () => {
    const { repo } = deleting("mercato_open");

    await expect(
      deleteManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" }),
    ).rejects.toEqual(new UseCaseError("MANAGER_DELETE_MERCATO_OPEN"));
  });

  it("refuses to let a participant who did not create the league delete it", async () => {
    const { repo } = deleting("not_owner");

    await expect(
      deleteManagerLeague({ managerLeagues: repo }).execute({ id: "league-1" }),
    ).rejects.toEqual(new UseCaseError("NOT_LEAGUE_OWNER"));
  });
});

describe("participantLookup", () => {
  it("finds a participant of the league and reads anyone else as a player who left", () => {
    const ana = { userId: "ana", pseudo: "Ana", outfit: DEFAULT_OUTFIT };
    const participant = participantLookup([ana]);
    expect(participant("ana")).toEqual(ana);
    expect(participant("gone")).toEqual({ userId: "gone", pseudo: null, outfit: DEFAULT_OUTFIT });
  });
});
