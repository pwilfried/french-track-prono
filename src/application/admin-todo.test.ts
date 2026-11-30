import { describe, expect, it } from "vitest";

import { eventPhase } from "@/domain/countdown";

import { getAdminTodo, type AdminTodoPorts } from "./admin-todo";
import type { BacklogEvent } from "./result-backlog";
import type { AdminClub } from "./club-admin";
import type { AdminLeague } from "./league-moderation";

const NOW = new Date("2026-08-10T12:00:00Z");

function event(id: string, lockAt: string, competitionSlug = "uc-2026"): BacklogEvent {
  return {
    id,
    slug: id,
    discipline: "100 m",
    gender: "F",
    startsAt: lockAt,
    lockAt,
    isFeatured: false,
    status: "upcoming",
    round: "final",
    competitionSlug,
    competitionName: competitionSlug,
  };
}

const club = (id: string, validated: boolean): AdminClub => ({
  id,
  name: id,
  city: "Fictiville",
  department: "92",
  source: "player",
  validated,
  playerCount: 1,
  createdAt: "2026-11-08T10:00:00.000Z",
});

const league = (id: string, reportCount: number): AdminLeague => ({
  id,
  name: id,
  emoji: "🏆",
  isPublic: true,
  owner: "Patronne",
  createdAt: "2026-11-08T10:00:00.000Z",
  memberCount: 3,
  reportCount,
  competitions: [],
});

/** Two competitions: one already over with a result left, one going on (results entered left out). */
const backlog: AdminTodoPorts["backlog"] = {
  async listWithoutResult(now) {
    return [
      event("locked-no-result", "2026-08-10T10:00:00Z"),
      event("open", "2026-08-11T10:00:00Z"),
      event("finished-meeting", "2026-08-01T19:00:00Z", "past-meeting"),
    ].filter((e) => eventPhase(now, e.lockAt) === "locked");
  },
};

function ports(overrides: Partial<AdminTodoPorts> = {}): AdminTodoPorts {
  return {
    backlog,
    clubs: {
      list: async (_query, pendingOnly) =>
        [club("a", false), club("b", false), club("c", true)].filter(
          (c) => !pendingOnly || !c.validated,
        ),
      save: async () => "unknown",
      validate: async () => "unknown",
      remove: async () => "unknown",
      merge: async () => "unknown",
    },
    moderation: {
      list: async () => [league("l1", 2), league("l2", 0)],
      members: async () => [],
      dismissReports: async () => "unknown",
      removeMember: async () => "unknown",
      rename: async () => "unknown",
      remove: async () => "unknown",
    },
    ...overrides,
  };
}

describe("admin to-do counters", () => {
  it("counts locked events without a result of every competition, clubs to validate and reported leagues", async () => {
    // given an admin with work waiting in each section, and a result left on a finished meeting
    // when the counters are read
    const todo = await getAdminTodo(ports()).execute({ now: NOW });
    // then each section gets its count
    expect(todo).toEqual({ results: 2, clubs: 2, leagues: 1 });
  });

  it("leaves a counter out when its section cannot be read", async () => {
    // given the league moderation is not reachable and clubs answer "not admin"
    const todo = await getAdminTodo(
      ports({
        moderation: {
          list: async () => {
            throw new Error("down");
          },
          members: async () => [],
          dismissReports: async () => "unknown",
          removeMember: async () => "unknown",
          rename: async () => "unknown",
          remove: async () => "unknown",
        },
        clubs: {
          list: async () => "not_admin",
          save: async () => "unknown",
          validate: async () => "unknown",
          remove: async () => "unknown",
          merge: async () => "unknown",
        },
      }),
    ).execute({ now: NOW });
    // then the other counters still show
    expect(todo).toEqual({ results: 2, clubs: null, leagues: null });
  });
});
