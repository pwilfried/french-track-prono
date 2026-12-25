import { describe, expect, it } from "vitest";

import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import { DEFAULT_CUTOVER } from "@/domain/season";

import { UseCaseError } from "./errors";
import {
  deleteReportedLeague,
  dismissLeagueReports,
  getLeagueMembers,
  listAdminLeagues,
  removeLeagueMember,
  renameReportedLeague,
  type AdminLeague,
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

function repository(
  overrides: Partial<LeagueModerationRepository> = {},
): LeagueModerationRepository {
  return {
    list: async () => [],
    counting: async () => "unknown",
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
      },
    ];

    expect(
      await listAdminLeagues({ moderation: repository({ list: async () => leagues }) }).execute(),
    ).toEqual(leagues);
  });

  it("ranks the members like the league page: chrono, sabotage, mirror, this season only", async () => {
    // given a league of two seasons where Ana, Bob, Cleo and Dan play four jokers on the final
    const bib = { number: 7, color: "blue" as const };
    const line = (userId: string, points: number, eventId = "e1"): RankingLine => ({
      userId,
      pseudo: userId,
      bib,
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
        counting: async () => ({
          ownerId: "Bob",
          competitionSlugs: ["before", "winter"],
          members: [
            { userId: "Ana", pseudo: "Ana", bib },
            { userId: "Bob", pseudo: "Bob", bib },
            { userId: "Cleo", pseudo: "Cleo", bib },
            { userId: "Dan", pseudo: "Dan", bib, leftAt: "2027-01-10T00:00:00.000Z" },
            { userId: "Eve", pseudo: "Eve", bib, excludedFrom: ["winter"] },
          ],
          plays: [
            { userId: "Bob", eventId: "e1", joker: "sabotage", target: "Ana" },
            { userId: "Cleo", eventId: "e1", joker: "mirror" },
            { userId: "Dan", eventId: "e1", joker: "chrono", mark: 9.85 },
          ],
        }),
      }),
    };

    // when the admin opens its sheet in January
    const members = await getLeagueMembers(ports).execute({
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
        getLeagueMembers({ moderation, ranking: { competitionLines: async () => [] } }).execute({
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
