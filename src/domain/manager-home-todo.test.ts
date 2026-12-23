import { describe, expect, it } from "vitest";

import { managerTodos, type ManagerTodoInput } from "./manager-home-todo";

const NOW = "2026-11-13T12:00:00.000Z";
const base: ManagerTodoInput = {
  leagueId: "l1",
  leagueName: "Copains",
  step: "points",
  mercato: null,
  lineup: null,
  round: null,
  opponent: null,
};

describe("managerTodos", () => {
  it("gives no line when nothing waits for the player", () => {
    expect(managerTodos([base], NOW)).toEqual([]);
  });

  it("lists the lineup to validate with its matchday and opponent", () => {
    const todos = managerTodos(
      [
        {
          ...base,
          step: "lineup",
          lineup: { slug: "m", lockAt: "2026-11-14T12:00:00.000Z" },
          round: { current: 3 },
          opponent: "Max",
        },
      ],
      NOW,
    );
    expect(todos).toMatchObject([{ kind: "lineup", tag: "J3", opponent: "Max" }]);
  });

  it("orders the lines by nearest deadline and skips a passed one", () => {
    const todos = managerTodos(
      [
        {
          ...base,
          leagueId: "a",
          step: "mercato",
          mercato: { round: 2, endsAt: "2026-11-15T00:00:00.000Z" },
        },
        {
          ...base,
          leagueId: "b",
          step: "mercato",
          mercato: { round: 1, endsAt: "2026-11-14T00:00:00.000Z" },
        },
        {
          ...base,
          leagueId: "c",
          step: "mercato",
          mercato: { round: 1, endsAt: "2026-11-13T00:00:00.000Z" },
        },
      ],
      NOW,
    );
    expect(todos.map((t) => t.leagueId)).toEqual(["b", "a"]);
  });
});
