import { describe, expect, it } from "vitest";

import type { EventDetail } from "@/domain/event";

import { UseCaseError } from "./errors";
import { previewEvening, sendEveningEvent } from "./evening-results";

const DOC = `Men's 100m Final
1 Alex EXEMPLE FRA 9.85
2 Ben TEST FRA 9.90
3 Carl ESSAI FRA 9.95
Men's 100m Heats
1 Dan AUTRE FRA 10.20`;

const names = ["Alex EXEMPLE", "Ben TEST", "Carl ESSAI"];
const event = (lockAt: string): EventDetail =>
  ({
    id: "e1",
    slug: "100-m-men-final",
    discipline: "100 m",
    gender: "M",
    startsAt: lockAt,
    lockAt,
    isFeatured: false,
    status: "upcoming",
    round: "final",
    entries: names.map((name, i) => ({
      athleteId: `a${i}`,
      slug: `a${i}`,
      name,
      countryCode: "FRA",
      seasonBest: null,
    })),
    results: [],
    subDisciplines: [],
    previousRounds: [],
    markUnit: "time",
  }) as EventDetail;

const ports = (lockAt: string) =>
  ({
    events: {
      listByCompetition: async () => [event(lockAt)],
      findBySlug: async () => event(lockAt),
    },
    performances: {
      find: async () => [],
      linedUp: async () => [],
      placeScoring: async () => ({ individualFinal: true, express: false, nationalTeam: false }),
      knownRecords: async () => ({
        day: "2026-07-10",
        records: [{ athleteId: "a1", kind: "pb", mark: "9.80", value: 9.8, date: "2025-07-01" }],
      }),
      finishedSeasons: async () => 2,
      replace: async () => "saved",
    },
    documents: { pdfLines: async () => "unreadable" },
    now: () => new Date("2026-07-10T20:00:00Z"),
  }) as never;

describe("evening results use cases", () => {
  it("reads a whole evening and leaves the heats apart", async () => {
    const preview = await previewEvening(ports("2026-07-10T18:00:00Z")).execute({
      competitionSlug: "meet",
      source: { kind: "text", text: DOC },
    });
    expect(preview.items).toHaveLength(1);
    expect(preview.items[0]!.problems).toEqual([]);
    expect(preview.skipped).toHaveLength(1);
    // The Manager seasons already over that these results may change (#3012)
    expect(preview.finishedSeasons).toBe(2);
  });

  it("tells the PB of the document the known record beats, without blocking the event (#2396)", async () => {
    const preview = await previewEvening(ports("2026-07-10T18:00:00Z")).execute({
      competitionSlug: "meet",
      source: { kind: "text", text: DOC.replace("9.90", "9.90 PB").replace("9.85", "9.85 PB") },
    });

    expect(preview.items[0]!.recordGaps).toEqual([
      { athleteId: "a1", kind: "pb", mark: "9.90", known: "9.80" },
    ]);
    expect(preview.items[0]!.problems).toEqual([]);
  });

  it("refuses to send an event whose predictions are still open", async () => {
    await expect(
      sendEveningEvent(ports("2026-07-11T18:00:00Z")).execute({
        competitionSlug: "meet",
        block: 0,
        text: DOC,
        correct: false,
      }),
    ).rejects.toMatchObject({ code: "EVENING_EVENT_OPEN" });
  });

  it("sends an incomplete podium only once confirmed (#2382)", async () => {
    const saved: unknown[] = [];
    const base = ports("2026-07-10T18:00:00Z") as Record<string, object>;
    const closed = {
      ...base,
      performances: {
        ...base.performances,
        // Stops right after the sheet is written: the points have their own tests.
        replace: async (_: string, lines: unknown) => {
          saved.push(lines);
          return "cancelled";
        },
      },
    } as never;
    const send = (confirmed: object) =>
      sendEveningEvent(closed).execute({
        competitionSlug: "meet",
        block: 0,
        text: DOC.replace("3 Carl ESSAI FRA 9.95\n", ""),
        correct: false,
        confirmed,
      });

    await expect(send({})).rejects.toMatchObject({ code: "EVENING_EVENT_NOT_READY" });
    await expect(send({ outOfRange: true })).rejects.toMatchObject({
      code: "EVENING_EVENT_NOT_READY",
    });
    expect(saved).toEqual([]);
    await expect(send({ incomplete: true })).rejects.toMatchObject({ code: "EVENT_CANCELLED" });
    expect(saved).toHaveLength(1);
  });

  it("refuses a document that is too long", async () => {
    await expect(
      previewEvening(ports("2026-07-10T18:00:00Z")).execute({
        competitionSlug: "meet",
        source: { kind: "text", text: "x\n".repeat(3_001) },
      }),
    ).rejects.toBeInstanceOf(UseCaseError);
  });
});
