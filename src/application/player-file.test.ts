import { describe, expect, it } from "vitest";

import { DEFAULT_REMINDER_SETTINGS } from "@/domain/reminders";

import { UseCaseError } from "./errors";
import { getPlayerFile, type PlayerFileData } from "./player-file";
import type { AdminPlayer, PlayerModerationRepository } from "./player-moderation";

const player: AdminPlayer = {
  id: "p1",
  pseudo: "Gazelle",
  bib: { number: 7, color: "blue" },
  suspended: true,
  isAdmin: false,
  joinedAt: "2026-11-01T00:00:00.000Z",
  club: null,
  points: 20,
  predictions: 3,
  leagues: 2,
  lastActiveAt: "2026-11-09T00:00:00.000Z",
  reports: 0,
  rank: 4,
};
const team = {
  id: "m1",
  name: "Ligue du mardi",
  isOwner: false,
  athletes: 9,
  members: ["p1", "p2"],
  matchdays: [{ round: 1, competitionId: "c1", bonus: false }],
  fixtures: [{ round: 1, home: "p1", away: "p2" }],
  scores: [
    { competitionId: "c1", userId: "p1", total: 40 },
    { competitionId: "c1", userId: "p2", total: 55 },
  ],
};
const sanction = {
  id: "s1",
  kind: "suspension" as const,
  reason: "Spam",
  startsAt: "2026-11-01T00:00:00.000Z",
  endsAt: "2026-11-08T00:00:00.000Z",
  lifted: false,
  running: false,
};
const data: PlayerFileData = {
  ownedLeagues: ["l2"],
  predictions: [],
  managerTeams: [team, { ...team, id: "m2", scores: [] }],
  trophies: [],
  reports: [],
  sanctions: [{ ...sanction, id: "s2", running: true }, sanction],
  support: {
    lastSignInAt: null,
    emailConfirmed: true,
    demo: false,
    notified: false,
    reminders: null,
  },
};

const fileOf = (isAdmin: boolean, file: PlayerFileData | null = data) =>
  getPlayerFile({
    players: {
      find: async () => (isAdmin ? (file ? player : null) : "not_admin"),
      leaguesOf: async () =>
        isAdmin
          ? [
              { id: "l1", name: "Team", memberCount: 8, rank: 1 },
              { id: "l2", name: "Stade", memberCount: 3, rank: 2 },
            ]
          : "not_admin",
      file: async () => (isAdmin ? file : "not_admin"),
    } as Partial<PlayerModerationRepository> as PlayerModerationRepository,
  }).execute({ playerId: "p1" });

describe("the admin opens the file of a player", () => {
  it("sees who runs each league, and the place in each Manager league once scored", async () => {
    const file = await fileOf(true);
    expect(file?.leagues.map((l) => [l.name, l.isOwner])).toEqual([
      ["Team", false],
      ["Stade", true],
    ]);
    // Beaten on the only matchday; no place before the first one.
    expect(file?.managerTeams).toEqual([
      { id: "m1", name: team.name, isOwner: false, athletes: 9, players: 2, rank: 2 },
      { id: "m2", name: team.name, isOwner: false, athletes: 9, players: 2, rank: null },
    ]);
  });

  it("counts the place of a player who left in the rank, as the league page does", async () => {
    const gone = { ...team, members: ["p1"] };
    const file = await fileOf(true, { ...data, managerTeams: [gone] });
    expect(file?.managerTeams[0]).toMatchObject({ players: 2, rank: 2 });
  });

  it("sees the suspension that runs, and the reminders of a player who never changed them", async () => {
    const file = await fileOf(true);
    expect(file?.suspension?.id).toBe("s2");
    expect(file?.support.reminders).toEqual(DEFAULT_REMINDER_SETTINGS.families);
  });

  it("finds nothing for a player who is gone", async () => {
    expect(await fileOf(true, null)).toBeNull();
  });

  it("refuses a player who is not admin", async () => {
    await expect(fileOf(false)).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});
