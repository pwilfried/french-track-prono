import { describe, expect, it } from "vitest";

import type { EventSummary } from "@/domain/event";

import type { CompetitionSummary } from "./create-competition";
import { playerScale, scaleTargets } from "./scale-calendar";
import type { ScoringRule } from "./scoring-rules";

const NOW = new Date("2027-08-20T12:00:00Z");

type Fake = { slug: string; days: [string, string]; locks?: string[]; draft?: boolean };

function world(
  fakes: Fake[],
  scales: { current: ScoringRule[]; of?: Record<string, ScoringRule[]> } = { current: [] },
) {
  const ports = {
    competitions: {
      list: async () =>
        fakes.map(
          ({ slug, days: [startsOn, endsOn], draft = false }) =>
            ({ slug, name: `Nom de ${slug}`, startsOn, endsOn, draft }) as CompetitionSummary,
        ),
    },
    events: {
      listByCompetition: async (slug: string) =>
        (fakes.find((c) => c.slug === slug)?.locks ?? []).map(
          (lockAt) => ({ lockAt }) as EventSummary,
        ),
    },
    rules: {
      list: async () => scales.current,
      ofCompetition: async (slug: string) => scales.of?.[slug] ?? [],
    },
  };
  return {
    targets: () => scaleTargets(ports).execute({ now: NOW }),
    shown: () => playerScale(ports).execute({ now: NOW }),
  };
}

const over: Fake = {
  slug: "over",
  days: ["2027-08-01", "2027-08-02"],
  locks: ["2027-08-01T18:00:00Z"],
};
const running: Fake = {
  slug: "running",
  days: ["2027-08-19", "2027-08-22"],
  locks: ["2027-08-21T18:00:00Z", "2027-08-19T18:00:00Z"],
};
const meeting: Fake = {
  slug: "meeting",
  days: ["2027-08-28", "2027-08-28"],
  locks: ["2027-08-28T18:00:00Z"],
};
const later: Fake = { slug: "later", days: ["2027-09-10", "2027-09-12"] };

describe("scaleTargets", () => {
  it("names the next competition still to lock and those under way", async () => {
    expect(await world([later, meeting, over, running]).targets()).toEqual({
      next: { slug: "meeting", name: "Nom de meeting", startsOn: "2027-08-28" },
      underway: [{ slug: "running", name: "Nom de running", startsOn: "2027-08-19" }],
    });
  });

  it("counts a competition that started today but has not locked yet as the next one", async () => {
    const today: Fake = {
      slug: "today",
      days: ["2027-08-20", "2027-08-21"],
      locks: ["2027-08-20T18:00:00Z"],
    };

    expect(await world([meeting, today]).targets()).toMatchObject({
      next: { slug: "today" },
      underway: [],
    });
  });

  it("takes a coming competition without an event, never a draft", async () => {
    const draft: Fake = { ...meeting, slug: "draft", draft: true };

    expect((await world([draft, later]).targets()).next?.slug).toBe("later");
    expect(await world([draft, over]).targets()).toEqual({ next: null, underway: [] });
  });
});

describe("playerScale", () => {
  const three = [{ key: "perfect_podium", value: 3 }];
  const four = [{ key: "perfect_podium", value: 4 }];

  it("shows the scale of the last competition locked, and the change planned for the next one", async () => {
    const w = world([over, running, meeting], {
      current: four,
      of: { over: four, running: three },
    });

    expect(await w.shown()).toEqual({
      rules: three,
      planned: {
        from: "Nom de meeting",
        changes: [{ key: "perfect_podium", before: 3, after: 4 }],
      },
    });
  });

  it("keeps the change planned between two competitions, and without a next one", async () => {
    const w = world([over], { current: four, of: { over: three } });

    expect(await w.shown()).toMatchObject({ rules: three, planned: { from: null } });
  });

  it("plans nothing once a competition has locked with the new scale", async () => {
    const w = world([over, running, meeting], {
      current: four,
      of: { over: three, running: four },
    });

    expect(await w.shown()).toEqual({ rules: four, planned: null });
  });

  it("shows the current scale while no competition has locked", async () => {
    expect(await world([meeting], { current: four }).shown()).toEqual({
      rules: four,
      planned: null,
    });
  });
});
