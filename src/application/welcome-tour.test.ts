import { describe, expect, it } from "vitest";

import { finishWelcomeTour, showWelcomeTour, type WelcomeTourRepository } from "./welcome-tour";

const now = new Date("2026-12-06T12:00:00.000Z");

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakeTours(): WelcomeTourRepository {
  const seen = new Map<string, Date>();
  return {
    seenAt: async (userId) => seen.get(userId) ?? null,
    markSeen: async (userId, at) => void seen.set(userId, at),
  };
}

describe("the welcome tour", () => {
  it("shows the tour to a new player who has not left it yet", async () => {
    // Given a new player
    const tours = fakeTours();
    // When they land on the tour
    const shown = await showWelcomeTour({ tours }).execute({ userId: "new", replay: false });
    // Then it is shown
    expect(shown).toBe(true);
  });

  it("does not show the tour again once the player has left it", async () => {
    // Given a player who pressed « Passer »
    const tours = fakeTours();
    await finishWelcomeTour({ tours }).execute({ userId: "me", now });
    // When they come back to the tour
    const shown = await showWelcomeTour({ tours }).execute({ userId: "me", replay: false });
    // Then it is not shown, and another player still gets it
    expect(shown).toBe(false);
    expect(await showWelcomeTour({ tours }).execute({ userId: "other", replay: false })).toBe(true);
  });

  it("shows the tour again when the player asks for it from the settings", async () => {
    // Given a player who has seen the tour
    const tours = fakeTours();
    await finishWelcomeTour({ tours }).execute({ userId: "me", now });
    // When they press « Revoir la visite »
    const shown = await showWelcomeTour({ tours }).execute({ userId: "me", replay: true });
    // Then it is shown
    expect(shown).toBe(true);
  });

  it("keeps the first time the tour was left", async () => {
    // Given a player who left the tour, then saw it again a week later
    const tours = fakeTours();
    await finishWelcomeTour({ tours }).execute({ userId: "me", now });
    const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    // When they leave it again
    await finishWelcomeTour({ tours }).execute({ userId: "me", now: weekLater });
    // Then the marker keeps the first date
    expect((await tours.seenAt("me"))?.toISOString()).toBe(now.toISOString());
  });
});
