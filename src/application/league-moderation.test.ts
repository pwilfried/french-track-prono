import { describe, expect, it } from "vitest";

import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { DEFAULT_CUTOVER } from "@/domain/season";

import { UseCaseError } from "./errors";
import {
  deleteReportedLeague,
  dismissLeagueReports,
  getLeagueFile,
  listAdminLeagues,
  removeLeagueMember,
  renameReportedLeague,
  setLeagueAdmin,
  setOfficialLeague,
  type AdminLeague,
  type AdminLeagueProfile,
  type LeagueModerationRepository,
} from "./league-moderation";
import type { RankingLine } from "./rankings";

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error);
  }
};

const profile = (over: Partial<AdminLeagueProfile> = {}): AdminLeagueProfile => ({
  name: "Les Foulées du jeudi",
  isPublic: false,
  isOfficial: false,
  createdAt: "2026-11-08T10:00:00.000Z",
  competitions: [],
  closed: false,
  reports: 0,
  jokers: 5,
  ownerId: "Bob",
  activity: [],
  ...over,
});
const lately = (userId: string, predictions = 1, over = {}) => ({
  userId,
  predictions,
  lastActiveAt: "2026-12-18T10:00:00.000Z",
  idle: false,
  suspended: false,
  ...over,
});

function repository(
  overrides: Partial<LeagueModerationRepository> = {},
): LeagueModerationRepository {
  return {
    list: async () => [],
    counting: async () => "unknown",
    profile: async () => profile(),
    setAdmin: async () => ({ line: "a1" }),
    setOfficial: async () => "unchanged",
    dismissReports: async () => "done",
    removeMember: async () => "done",
    rename: async () => "done",
    remove: async () => "done",
    ...overrides,
  };
}

describe("league moderation", () => {
  it("lists every league for the admin", async () => {
    const leagues: AdminLeague[] = [
      {
        id: "l1",
        name: "Douteuse",
        isPublic: true,
        owner: "Patronne",
        createdAt: "2026-11-08T10:00:00.000Z",
        memberCount: 12,
        reportCount: 3,
        competitions: ["Championnats d'Europe"],
        ownerIdle: false,
        isOfficial: false,
      },
    ];

    expect(
      await listAdminLeagues({ moderation: repository({ list: async () => leagues }) }).execute(),
    ).toEqual(leagues);
  });

  it("ranks the members like the league page: chrono, sabotage, mirror, this season only", async () => {
    // given a league of two seasons where Ana, Bob, Cleo and Dan play four jokers on the final
    const outfit = { ...DEFAULT_OUTFIT, number: 7, color: "blue" } as const;
    const line = (userId: string, points: number, eventId = "e1"): RankingLine => ({
      userId,
      pseudo: userId,
      outfit,
      points,
      reasons: [],
      eventId,
      eventStartsAt: "2027-01-09T18:00:00.000Z",
      eventLockAt: "2027-01-09T18:00:00.000Z",
      eventFamily: "sprint",
      winnerMark: 9.85,
      chronoMargin: 0.1,
      jokerValues: { ...DEFAULT_JOKER_VALUES, sabotage: 25, chrono: 20, mirror: 8 },
    });
    const lines: Record<string, RankingLine[]> = {
      winter: [line("Ana", 12), line("Bob", 4), line("Cleo", 3), line("Dan", 1), line("Eve", 9)],
      before: [line("Bob", 90, "e0")],
    };
    const ports = {
      ranking: { competitionLines: async (slug: string) => lines[slug] ?? [] },
      moderation: repository({
        profile: async () =>
          profile({ activity: ["Ana", "Bob", "Cleo", "Eve"].map((id) => lately(id)) }),
        counting: async () => ({
          competitionSlugs: ["before", "winter"],
          members: [
            { userId: "Ana", pseudo: "Ana", outfit },
            { userId: "Bob", pseudo: "Bob", outfit },
            { userId: "Cleo", pseudo: "Cleo", outfit },
            { userId: "Dan", pseudo: "Dan", outfit, leftAt: "2027-01-10T00:00:00.000Z" },
            { userId: "Eve", pseudo: "Eve", outfit, excludedFrom: ["winter"] },
          ],
          plays: [
            { userId: "Bob", eventId: "e1", joker: "sabotage", target: "Ana" },
            { userId: "Cleo", eventId: "e1", joker: "mirror" },
            { userId: "Dan", eventId: "e1", joker: "chrono", mark: 9.85 },
          ],
        }),
      }),
    };

    // when the admin opens its file in January
    const { members, handover } = await getLeagueFile(ports).execute({
      leagueId: "l1",
      competitions: [
        { slug: "before", endsOn: "2026-08-20", withResults: 1 },
        { slug: "winter", endsOn: "2027-01-10", withResults: 1 },
      ],
      today: "2027-01-10",
      cutover: DEFAULT_CUTOVER,
    });

    // then Dan (1 + 20) leads but has left; Cleo mirrors Ana's 12 - 25 % = 9, + 8
    expect(members.map((m) => [m.pseudo, m.points, m.rank, m.isOwner])).toEqual([
      ["Cleo", 17, 2, false],
      ["Ana", 9, 3, false],
      ["Bob", 4, 4, true],
      ["Eve", 0, null, false],
    ]);
    // and nobody has to take over: Bob is active
    expect(handover).toBeNull();
  });

  it("proposes the most active member when the admin of the league is inactive", async () => {
    // given Bob, gone for 52 days, Ana and Cleo, active, and Dan, suspended
    const outfit = { ...DEFAULT_OUTFIT, number: 7, color: "blue" } as const;
    const file = (over: Partial<AdminLeagueProfile> = {}) =>
      getLeagueFile({
        ranking: { competitionLines: async () => [] },
        moderation: repository({
          profile: async () =>
            profile({
              activity: [
                lately("Ana", 12),
                lately("Bob", 0, { idle: true }),
                lately("Cleo", 41),
                lately("Dan", 60, { suspended: true }),
              ],
              ...over,
            }),
          counting: async () => ({
            competitionSlugs: [],
            members: ["Ana", "Bob", "Cleo", "Dan"].map((id) => ({
              userId: id,
              pseudo: id,
              outfit,
            })),
            plays: [],
          }),
        }),
      }).execute({
        leagueId: "l1",
        competitions: [],
        today: "2027-01-10",
        cutover: DEFAULT_CUTOVER,
      });

    // when the admin opens the file, then Cleo comes first and Dan is not proposed
    const { handover } = await file();
    expect(handover?.admin.pseudo).toBe("Bob");
    expect(handover?.heirs.map((m) => m.pseudo)).toEqual(["Cleo", "Ana"]);
    // and the official league keeps its admin
    expect((await file({ isOfficial: true })).handover).toBeNull();
  });

  it("names a new admin and gives the line that undoes it, or says why not", async () => {
    const named = (outcome: Awaited<ReturnType<LeagueModerationRepository["setAdmin"]>>) =>
      setLeagueAdmin({ moderation: repository({ setAdmin: async () => outcome }) }).execute({
        leagueId: "l1",
        userId: "u2",
      });
    expect(await named({ line: "a1" })).toEqual({ line: "a1" });
    expect(await codeOf(named("not_admin"))).toBe("NOT_ADMIN");
    expect(await codeOf(named("unknown"))).toBe("LEAGUE_MEMBER_UNKNOWN");
    expect(await codeOf(named("has_admin"))).toBe("LEAGUE_ADMIN_ACTIVE");
    expect(await codeOf(named("refused"))).toBe("LEAGUE_HEIR_REFUSED");
  });

  it("makes a league official and names the one that lost the status, or says why not", async () => {
    const switched = (outcome: Awaited<ReturnType<LeagueModerationRepository["setOfficial"]>>) =>
      setOfficialLeague({ moderation: repository({ setOfficial: async () => outcome }) }).execute({
        leagueId: "l1",
        official: true,
      });
    const change = { line: "a1", former: "Les Lièvres" };
    expect(await switched(change)).toEqual(change);
    expect(await switched("unchanged")).toBeNull();
    expect(await codeOf(switched("not_admin"))).toBe("NOT_ADMIN");
    expect(await codeOf(switched("unknown"))).toBe("LEAGUE_NOT_FOUND");
    expect(await codeOf(switched("refused"))).toBe("LEAGUE_OFFICIAL_REFUSED");
  });

  it("dismisses the reports of a league", async () => {
    const dismissed: string[] = [];
    const moderation = repository({
      dismissReports: async (id) => {
        dismissed.push(id);
        return "done";
      },
    });
    await dismissLeagueReports({ moderation }).execute({ leagueId: "l1" });
    expect(dismissed).toEqual(["l1"]);
  });

  it("removes a member, never the owner", async () => {
    expect(
      await codeOf(
        removeLeagueMember({ moderation: repository() }).execute({ leagueId: "l1", userId: "u2" }),
      ),
    ).toBe("no error");
    expect(
      await codeOf(
        removeLeagueMember({
          moderation: repository({ removeMember: async () => "owner" }),
        }).execute({ leagueId: "l1", userId: "u1" }),
      ),
    ).toBe("LEAGUE_OWNER_STAYS");
    expect(
      await codeOf(
        removeLeagueMember({
          moderation: repository({ removeMember: async () => "unknown" }),
        }).execute({ leagueId: "l1", userId: "zz" }),
      ),
    ).toBe("LEAGUE_MEMBER_UNKNOWN");
  });

  it("refuses a player who is not admin with NOT_ADMIN", async () => {
    const moderation = repository({
      list: async () => "not_admin",
      counting: async () => "not_admin",
      dismissReports: async () => "not_admin",
      removeMember: async () => "not_admin",
      rename: async () => "not_admin",
      remove: async () => "not_admin",
    });

    expect(await codeOf(listAdminLeagues({ moderation }).execute())).toBe("NOT_ADMIN");
    expect(
      await codeOf(
        getLeagueFile({ moderation, ranking: { competitionLines: async () => [] } }).execute({
          leagueId: "l1",
          competitions: [],
          today: "2027-01-10",
          cutover: DEFAULT_CUTOVER,
        }),
      ),
    ).toBe("NOT_ADMIN");
    expect(await codeOf(dismissLeagueReports({ moderation }).execute({ leagueId: "l1" }))).toBe(
      "NOT_ADMIN",
    );
    expect(
      await codeOf(
        renameReportedLeague({ moderation }).execute({ leagueId: "l1", name: "Nouveau" }),
      ),
    ).toBe("NOT_ADMIN");
    expect(await codeOf(deleteReportedLeague({ moderation }).execute({ leagueId: "l1" }))).toBe(
      "NOT_ADMIN",
    );
  });

  it("renames with the cleaned name, and refuses a banned or invalid one", async () => {
    const asked: string[] = [];
    const moderation = repository({
      rename: async (_, name) => {
        asked.push(name);
        return "done";
      },
    });

    await renameReportedLeague({ moderation }).execute({
      leagueId: "l1",
      name: "  Les   Gazelles ",
    });
    expect(asked).toEqual(["Les Gazelles"]);
    expect(
      await codeOf(
        renameReportedLeague({ moderation }).execute({ leagueId: "l1", name: "La FFA" }),
      ),
    ).toBe("LEAGUE_NAME_BANNED");
    expect(
      await codeOf(renameReportedLeague({ moderation }).execute({ leagueId: "l1", name: "A" })),
    ).toBe("LEAGUE_NAME_INVALID");
    expect(asked).toEqual(["Les Gazelles"]);
  });

  it("turns an unknown league into LEAGUE_NOT_FOUND", async () => {
    const moderation = repository({ remove: async () => "unknown", rename: async () => "unknown" });

    expect(await codeOf(deleteReportedLeague({ moderation }).execute({ leagueId: "x" }))).toBe(
      "LEAGUE_NOT_FOUND",
    );
    expect(
      await codeOf(
        renameReportedLeague({ moderation }).execute({ leagueId: "x", name: "Nouveau" }),
      ),
    ).toBe("LEAGUE_NOT_FOUND");
  });
});
