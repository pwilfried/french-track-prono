import { describe, expect, it } from "vitest";

import { gamePulse, ZERO_PULSE } from "./admin-dashboard";

const quiet = ZERO_PULSE;

describe("game pulse of the dashboard", () => {
  it("gives the share of active players who played the last evening, and its change", () => {
    const pulse = gamePulse({
      ...quiet,
      eveningPredictors: 2,
      eveningPlayers: 3,
      priorPredictors: 1,
      priorPlayers: 4,
    });
    expect(pulse.turnout).toEqual({ share: 67, change: 42 });
  });

  it("has no share and no change when there was no evening yet", () => {
    expect(gamePulse(quiet).turnout).toEqual({ share: null, change: null });
  });

  it("has a share but no change after the very first evening", () => {
    const pulse = gamePulse({ ...quiet, eveningPredictors: 1, eveningPlayers: 2 });
    expect(pulse.turnout).toEqual({ share: 50, change: null });
  });

  it("compares the active and new players with the 7 days before", () => {
    const pulse = gamePulse({
      ...quiet,
      activeWeek: 10,
      activePriorWeek: 12,
      newWeek: 5,
      newPriorWeek: 1,
    });
    expect(pulse.active).toEqual({ count: 10, change: -2 });
    expect(pulse.newPlayers).toEqual({ count: 5, change: 4 });
  });

  it("passes the leagues, the Manager teams and the predictions of the evening through", () => {
    const pulse = gamePulse({
      ...quiet,
      leaguesWeek: 3,
      managerTeams: 24,
      mercatosOpen: 2,
      eveningPredictions: 140,
      eveningFinals: 6,
    });
    expect(pulse).toMatchObject({
      leagues: 3,
      manager: { teams: 24, mercatos: 2 },
      predictions: { count: 140, finals: 6 },
    });
  });
});
