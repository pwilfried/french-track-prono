import { describe, expect, it } from "vitest";

import { NATIONAL_TEAM_DEFAULTS } from "@/domain/national-team";
import type { FrenchFinalist } from "@/domain/national-team-finals";
import type { PickableAthlete } from "@/domain/national-team-picks";

import {
  getMyNationalTeam,
  listPickableAthletes,
  setNationalTeamPick,
  type Announcement,
  type NationalTeamRepository,
} from "./national-team";

const lockAt = "2027-08-01T21:59:00.000Z";

const athlete = (athleteId: string, event: string): PickableAthlete => ({
  athleteId,
  name: `${athleteId} Démo`,
  gender: "F",
  disciplines: [{ name: event, family: "sprint" }],
});

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fake(
  open = true,
  announcement: Announcement | null = null,
  finals: FrenchFinalist[] = [],
) {
  const changes: unknown[][] = [];
  const nationalTeams: NationalTeamRepository = {
    find: async () =>
      open
        ? {
            ...NATIONAL_TEAM_DEFAULTS,
            lockAt,
            picks: [],
            announcement,
            endsOn: "2027-09-19",
            finals,
          }
        : null,
    athletes: async () => [athlete("lou", "400 m"), athlete("ines", "100 m")],
    setPick: async (...change) => void changes.push(change),
    ranking: async () => ({ players: 0, lines: [] }),
    leagues: async () => [],
    teamOf: async () => null,
  };
  return { nationalTeams, changes };
}

describe("getMyNationalTeam", () => {
  const read = (now: string, open = true) =>
    getMyNationalTeam(fake(open)).execute({ competitionSlug: "mondiaux", now: new Date(now) });

  it("is locked from the very instant of the lock", async () => {
    expect((await read("2027-08-01T21:58:59.000Z"))?.locked).toBe(false);
    expect((await read(lockAt))?.locked).toBe(true);
  });

  it("keeps the next announcement until its day, not after", async () => {
    const announcement: Announcement = {
      announcedOn: "2027-08-02",
      nextOn: "2027-08-23",
      selected: [],
      greatAbsent: null,
    };
    const nextOn = async (now: string) =>
      (
        await getMyNationalTeam(fake(true, announcement)).execute({
          competitionSlug: "mondiaux",
          now: new Date(now),
        })
      )?.announcement?.nextOn;
    expect(await nextOn("2027-08-23T20:00:00.000Z")).toBe("2027-08-23");
    expect(await nextOn("2027-08-23T22:00:00.000Z")).toBeNull();
  });

  it("is over the day after the last day of the championship, Paris time", async () => {
    // The evening of the last day goes on after midnight.
    expect((await read("2027-09-19T22:30:00.000Z"))?.over).toBe(false);
    expect((await read("2027-09-20T08:00:00.000Z"))?.over).toBe(true);
  });

  it("ranks the players from the announcement or a first French finalist, not a relay", async () => {
    const ranked = async (announcement: Announcement | null, ...teams: boolean[]) => {
      const finals = teams.map((team) => ({
        athleteId: "ines",
        name: "Inès Démo",
        event: "100 m",
        family: null,
        place: 8,
        team,
      }));
      return (
        await getMyNationalTeam(fake(true, announcement, finals)).execute({
          competitionSlug: "mondiaux",
          now: new Date("2027-09-12T20:00:00.000Z"),
        })
      )?.ranked;
    };
    expect(await ranked(null)).toBe(false);
    expect(await ranked(null, true)).toBe(false);
    expect(await ranked(null, true, false)).toBe(true);
    expect(
      await ranked({ announcedOn: "2027-08-02", nextOn: null, selected: [], greatAbsent: null }),
    ).toBe(true);
  });

  it("is nothing while it is not open", async () => {
    expect(await read(lockAt, false)).toBeNull();
  });
});

describe("listPickableAthletes", () => {
  it("lists the athletes by event", async () => {
    const listed = await listPickableAthletes(fake()).execute({ competitionSlug: "mondiaux" });
    expect(listed.map((a) => a.athleteId)).toEqual(["ines", "lou"]);
  });
});

describe("setNationalTeamPick", () => {
  it("saves one change", async () => {
    const ports = fake();
    const change = { competitionSlug: "mondiaux", athleteId: "ines", picked: false };
    await setNationalTeamPick(ports).execute(change);
    expect(ports.changes).toEqual([["mondiaux", "ines", false]]);
  });
});
