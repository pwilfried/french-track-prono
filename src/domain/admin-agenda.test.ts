import { describe, expect, it } from "vitest";

import { agendaWhen, locksSoon, sortTodo, type TodoLevel } from "./admin-agenda";
import { parisToUtc } from "./competition";

const at = (paris: string) => new Date(parisToUtc(paris));

describe("admin agenda", () => {
  it("names tonight, tomorrow and later by Paris competition day, the night until 6 am included", () => {
    const now = at("2026-08-10T18:00");
    const evening = (paris: string) => [{ startsAt: parisToUtc(paris) }];
    expect(agendaWhen(evening("2026-08-10T20:00"), now)).toBe("tonight");
    expect(agendaWhen(evening("2026-08-11T20:00"), now)).toBe("tomorrow");
    expect(agendaWhen(evening("2026-08-12T20:00"), now)).toBe("later");
    // At 2 am, the evening that began yesterday is still « tonight ».
    expect(agendaWhen(evening("2026-08-10T20:00"), at("2026-08-11T02:00"))).toBe("tonight");
  });

  it("says a lock is soon under 3 hours, and not once it has passed", () => {
    const now = at("2026-08-10T18:00");
    expect(locksSoon(parisToUtc("2026-08-10T20:00"), now)).toBe(true);
    expect(locksSoon(parisToUtc("2026-08-10T21:00"), now)).toBe(false);
    expect(locksSoon(parisToUtc("2026-08-10T17:00"), now)).toBe(false);
  });

  it("sorts the to-do list by urgency, then in its own order, without the empty lines", () => {
    const line = (kind: string, level: TodoLevel, count: number) => ({ kind, level, count });
    const sorted = sortTodo(
      [
        line("clubs", "info", 2),
        line("challenges", "todo", 1),
        line("results", "urgent", 3),
        line("odds", "urgent", 0),
        line("reports", "info", 1),
      ],
      ["results", "odds", "challenges", "reports", "clubs"],
    );
    expect(sorted.map((l) => l.kind)).toEqual(["results", "challenges", "reports", "clubs"]);
  });
});
