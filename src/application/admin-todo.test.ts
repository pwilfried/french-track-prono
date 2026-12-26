import { describe, expect, it } from "vitest";

import { eventPhase } from "@/domain/countdown";

import { getAdminTodo, type AdminTodoPorts } from "./admin-todo";
import type { BacklogEvent } from "./result-backlog";
import type { WikidataReview } from "./edit-athlete";
import type { AdminClub } from "./club-admin";
import type { InboxSuggestion } from "./suggestions";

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

const suggestion = (status: InboxSuggestion["status"]): InboxSuggestion => ({
  id: status,
  kind: "idea",
  text: "Une idée pour l'app",
  page: null,
  status,
  reply: null,
  createdAt: NOW,
  pseudo: "Fusee92",
});

/** Two competitions: one already over with a result left, one going on (results entered left out). */
const review = (id: string) => ({ id, name: id, candidates: [] }) as unknown as WikidataReview;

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
      merges: async () => [],
      undo: async () => "unknown",
    },
    reports: { next: async () => ({ left: 3, report: null }) },
    suggestions: { listAll: async () => [suggestion("received"), suggestion("done")] },
    athletes: { listToReview: async () => [review("a1"), review("a2"), review("a3")] },
    ...overrides,
  };
}

describe("admin to-do counters", () => {
  it("counts locked events without a result of every competition, clubs to validate and reports", async () => {
    // given an admin with work waiting in each section, and a result left on a finished meeting
    // when the counters are read
    const todo = await getAdminTodo(ports()).execute({ now: NOW });
    // then each section gets its count
    expect(todo).toEqual({ results: 2, clubs: 2, reports: 3, ideas: 1, athletes: 3 });
  });

  it("counts the suggestions received and not yet looked at (#1349)", async () => {
    // given three suggestions received, one already planned
    const todo = await getAdminTodo(
      ports({
        suggestions: {
          listAll: async () => [
            suggestion("received"),
            suggestion("received"),
            suggestion("planned"),
            suggestion("received"),
          ],
        },
      }),
    ).execute({ now: NOW });
    // then the inbox counter shows the received ones only
    expect(todo.ideas).toBe(3);
  });

  it("leaves a counter out when its section cannot be read", async () => {
    // given the reports are not reachable and clubs answer "not admin"
    const todo = await getAdminTodo(
      ports({
        reports: {
          next: async () => {
            throw new Error("down");
          },
        },
        clubs: {
          list: async () => "not_admin",
          save: async () => "unknown",
          validate: async () => "unknown",
          remove: async () => "unknown",
          merge: async () => "unknown",
          merges: async () => [],
          undo: async () => "unknown",
        },
        suggestions: { listAll: async () => "not_admin" },
        athletes: {
          listToReview: async () => {
            throw new Error("down");
          },
        },
      }),
    ).execute({ now: NOW });
    // then the other counters still show
    expect(todo).toEqual({ results: 2, clubs: null, reports: null, ideas: null, athletes: null });
  });
});
