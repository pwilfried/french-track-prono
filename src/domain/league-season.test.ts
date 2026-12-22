import { describe, expect, it } from "vitest";

import {
  canCloseLeague,
  closedLeagueAction,
  currentLeagueSeason,
  eventInProgress,
  leagueSeasonFinished,
  leagueSeasons,
  openingLeagueSeason,
  type LeagueSeasonCompetition,
} from "./league-season";
import { DEFAULT_CUTOVER } from "./season";

const scored = (lockAt: string) => ({ lockAt, scored: true });
const unscored = (lockAt: string) => ({ lockAt, scored: false });

// A meeting that starts in September and ends in October: it belongs to the season of its last day.
const astride: LeagueSeasonCompetition = {
  endsOn: "2027-10-02",
  events: [scored("2027-09-28T18:00:00Z"), scored("2027-10-02T18:00:00Z")],
};
const summer: LeagueSeasonCompetition = {
  endsOn: "2027-08-20",
  events: [scored("2027-08-18T18:00:00Z")],
};
const indoor: LeagueSeasonCompetition = {
  endsOn: "2028-02-20",
  events: [unscored("2028-02-19T18:00:00Z")],
};

describe("leagueSeasons", () => {
  it("puts a competition astride the cutover in the season of its last day", () => {
    expect(leagueSeasons([astride], DEFAULT_CUTOVER)).toEqual([2028]);
  });

  it("lists each season of a league once, oldest first", () => {
    expect(leagueSeasons([indoor, astride, summer], DEFAULT_CUTOVER)).toEqual([2027, 2028]);
  });

  it("gives no season to a league without competition", () => {
    expect(leagueSeasons([], DEFAULT_CUTOVER)).toEqual([]);
  });
});

describe("currentLeagueSeason", () => {
  it("shows the season of the nearest competition not over yet", () => {
    expect(currentLeagueSeason([summer, astride, indoor], "2027-09-30", DEFAULT_CUTOVER)).toBe(
      2028,
    );
  });

  it("shows a competition astride the cutover in its own season while it runs", () => {
    expect(currentLeagueSeason([summer, astride], "2027-09-29", DEFAULT_CUTOVER)).toBe(2028);
  });

  it("shows the last season of a league without any competition still running", () => {
    expect(currentLeagueSeason([summer, astride], "2027-12-01", DEFAULT_CUTOVER)).toBe(2028);
    expect(currentLeagueSeason([summer], "2027-12-01", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("shows today's season for a league without competition", () => {
    expect(currentLeagueSeason([], "2027-12-01", DEFAULT_CUTOVER)).toBe(2028);
  });
});

describe("openingLeagueSeason", () => {
  const competition = (endsOn: string, withResults: number) => ({ endsOn, withResults });

  it("opens on the only season with points, even when another one has a competition to come", () => {
    // Points in 2027 only (23 November 2026), a meeting of the summer before without any result.
    const list = [competition("2026-06-01", 0), competition("2026-11-23", 16)];
    expect(openingLeagueSeason(list, "2026-12-19", DEFAULT_CUTOVER)).toBe(2027);
    const ahead = [competition("2026-11-23", 16), competition("2027-10-10", 0)];
    expect(openingLeagueSeason(ahead, "2027-10-01", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("follows the nearest competition when several seasons have points, or none has", () => {
    const two = [competition("2026-06-01", 3), competition("2026-11-23", 2)];
    expect(openingLeagueSeason(two, "2026-12-19", DEFAULT_CUTOVER)).toBe(
      currentLeagueSeason(two, "2026-12-19", DEFAULT_CUTOVER),
    );
    const none = [competition("2027-10-10", 0)];
    expect(openingLeagueSeason(none, "2027-09-01", DEFAULT_CUTOVER)).toBe(2028);
  });
});

describe("eventInProgress", () => {
  const now = "2027-09-28T19:00:00Z";

  it("is in progress between its lock and its points", () => {
    expect(eventInProgress(unscored("2027-09-28T18:00:00Z"), now)).toBe(true);
  });

  it("is not in progress before its lock nor once its points exist", () => {
    expect(eventInProgress(unscored("2027-09-28T20:00:00Z"), now)).toBe(false);
    expect(eventInProgress(scored("2027-09-28T18:00:00Z"), now)).toBe(false);
  });
});

describe("canCloseLeague", () => {
  it("closes a league without any competition running", () => {
    expect(canCloseLeague([summer, astride], "2027-12-01T10:00:00Z")).toBe(true);
  });

  it("closes a league whose season has no locked event yet", () => {
    expect(canCloseLeague([indoor], "2027-12-01T10:00:00Z")).toBe(true);
  });

  it("does not close a league while one of its events is in progress", () => {
    expect(canCloseLeague([summer, indoor], "2028-02-19T19:00:00Z")).toBe(false);
  });

  it("closes a league without competition", () => {
    expect(canCloseLeague([], "2027-12-01T10:00:00Z")).toBe(true);
  });
});

describe("leagueSeasonFinished", () => {
  it("finishes a season once it is over and every event of its competitions is scored", () => {
    expect(leagueSeasonFinished(2027, [summer, astride], "2027-10-01", DEFAULT_CUTOVER)).toBe(true);
  });

  it("does not finish a season still running, even with every event scored", () => {
    expect(leagueSeasonFinished(2028, [astride], "2027-10-05", DEFAULT_CUTOVER)).toBe(false);
  });

  it("waits for the points of a competition astride the cutover", () => {
    const running = { ...astride, events: [unscored("2027-10-02T18:00:00Z")] };
    expect(leagueSeasonFinished(2028, [running], "2028-10-01", DEFAULT_CUTOVER)).toBe(false);
  });

  it("does not finish a season with an event never locked", () => {
    expect(leagueSeasonFinished(2028, [indoor], "2028-10-01", DEFAULT_CUTOVER)).toBe(false);
  });

  it("finishes a season over without any event, the ranking stays at zero", () => {
    expect(
      leagueSeasonFinished(
        2027,
        [{ endsOn: "2027-06-01", events: [] }],
        "2027-10-01",
        DEFAULT_CUTOVER,
      ),
    ).toBe(true);
  });

  it("ignores the competitions of the other seasons", () => {
    expect(leagueSeasonFinished(2027, [summer, indoor], "2027-10-01", DEFAULT_CUTOVER)).toBe(true);
  });
});

describe("closedLeagueAction", () => {
  it("reopens a league closed in the season still running", () => {
    expect(closedLeagueAction("2026-11-29", "2027-03-01", DEFAULT_CUTOVER)).toBe("reopen");
  });

  it("relaunches a league closed in a season now over", () => {
    expect(closedLeagueAction("2026-11-29", "2027-10-01", DEFAULT_CUTOVER)).toBe("relaunch");
  });
});
