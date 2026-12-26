import { describe, expect, it } from "vitest";

import { leagueHeirs, type LeagueActivity } from "./league-heir";

const member = (userId: string, activity: Partial<LeagueActivity> = {}) => ({
  userId,
  predictions: 0,
  lastActiveAt: "2026-12-18T10:00:00.000Z",
  idle: false,
  suspended: false,
  ...activity,
});
const ids = (members: ReturnType<typeof member>[]) =>
  leagueHeirs(members, "nina").map((m) => m.userId);

describe("the members who can take a league over", () => {
  it("come with the most predictions first, then the latest activity", () => {
    expect(
      ids([
        member("hugo", { predictions: 2 }),
        member("jade", { predictions: 12, lastActiveAt: "2026-12-10T10:00:00.000Z" }),
        member("leo", { predictions: 41 }),
        member("sam", { predictions: 12, lastActiveAt: "2026-12-19T10:00:00.000Z" }),
      ]),
    ).toEqual(["leo", "sam", "jade", "hugo"]);
  });

  it("are neither the admin in place, nor suspended, nor inactive", () => {
    expect(
      ids([
        member("nina", { predictions: 50 }),
        member("tom", { predictions: 40, suspended: true }),
        member("lou", { idle: true }),
        member("leo"),
      ]),
    ).toEqual(["leo"]);
    expect(ids([member("nina", { idle: true })])).toEqual([]);
  });
});
