import { describe, expect, it } from "vitest";

import type { Prediction, PredictionRepository } from "@/application/save-prediction";
import { OTHER_ATHLETE } from "@/domain/podium-draft";

export type Player = { userId: string; predictions: PredictionRepository };

/** An event the contract can use: its start list, and one athlete who is not on it. */
export type EventFixture = { eventId: string; athleteIds: string[]; outsiderId: string };

export type PredictionWorld = {
  competitionSlug: string;
  /** A player in a league counting the competition: he may predict. */
  newPlayer(): Promise<Player>;
  /** A player in no league of the competition (#311). */
  newPlayerWithoutLeague(): Promise<Player>;
  /** At least two events still open, in the same competition: 100 m races (marks in seconds). */
  openEvents: EventFixture[];
  /** From now on, the marks of an open event are plausible from 18.5 to 28 s only. */
  setNewBounds(eventId: string): void;
  /** Takes an athlete off the start list of an event players predicted (#3049). */
  withdraw(eventId: string, athleteId: string): void;
  /** An event already locked. */
  lockedEvent: EventFixture;
  /** A semi-final still open: rounds before the final are never predicted. */
  semiFinal: EventFixture;
};

/**
 * Contract of the PredictionRepository port, run against the in-memory fake AND the real Supabase
 * adapter. The real one needs open events: run `npm run db:open-events` first.
 */
export function predictionRepositoryContract(name: string, world: () => Promise<PredictionWorld>) {
  const prediction = (player: Player, event: EventFixture): Prediction => ({
    userId: player.userId,
    eventId: event.eventId,
    podium: {
      first: event.athleteIds[0]!,
      second: event.athleteIds[1]!,
      third: event.athleteIds[2]!,
    },
  });

  describe(`PredictionRepository contract: ${name}`, () => {
    it("finds nothing for an event the player has not predicted", async () => {
      const w = await world();
      const player = await w.newPlayer();

      expect(await player.predictions.find(player.userId, w.openEvents[0]!.eventId)).toBeNull();
    });

    it("saves a prediction and finds it again", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const wanted = prediction(player, w.openEvents[0]!);

      expect(await player.predictions.save(wanted)).toBe("saved");

      expect(await player.predictions.find(player.userId, wanted.eventId)).toEqual(wanted);
    });

    it("keeps the marks predicted with the podium", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const wanted: Prediction = {
        ...prediction(player, w.openEvents[0]!),
        marks: { first: 10.85, second: null, third: 11.2 },
      };

      expect(await player.predictions.save(wanted)).toBe("saved");

      expect(await player.predictions.find(player.userId, wanted.eventId)).toEqual(wanted);
    });

    it("refuses a mark outside the plausible range of the discipline (#702, #935)", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const absurd: Prediction = {
        ...prediction(player, w.openEvents[0]!),
        marks: { first: 10.85, second: 15, third: null },
      };

      expect(await player.predictions.save(absurd)).toBe("mark_out_of_range");

      expect(await player.predictions.find(player.userId, absurd.eventId)).toBeNull();
    });

    it("keeps a mark saved before new bounds with its athlete, refuses any other (#2552)", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const before: Prediction = {
        ...prediction(player, w.openEvents[0]!),
        marks: { first: 10.85, second: null, third: null },
      };
      expect(await player.predictions.save(before)).toBe("saved");
      w.setNewBounds(before.eventId);

      const { first, second, third } = before.podium;
      const swapped: Prediction = {
        ...before,
        podium: { first: second, second: first, third },
        marks: { first: null, second: 10.85, third: null },
      };
      expect(await player.predictions.save(swapped)).toBe("saved");
      const changed = { ...swapped, marks: { first: null, second: 10.86, third: null } };
      expect(await player.predictions.save(changed)).toBe("mark_out_of_range");
      const copied = { ...swapped, marks: { first: 10.85, second: 10.85, third: null } };
      expect(await player.predictions.save(copied)).toBe("mark_out_of_range");

      expect(await player.predictions.find(player.userId, before.eventId)).toEqual(swapped);
    });

    it("refuses « autre athlète » on an event played without odds", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const event = w.openEvents[0]!;
      const withOther: Prediction = {
        ...prediction(player, event),
        podium: { first: event.athleteIds[0]!, second: OTHER_ATHLETE, third: event.athleteIds[1]! },
      };

      expect(await player.predictions.save(withOther)).toBe("athlete_not_proposed");
      expect(await player.predictions.find(player.userId, event.eventId)).toBeNull();
    });

    it("replaces the previous prediction when the player saves again", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const event = w.openEvents[0]!;
      await player.predictions.save(prediction(player, event));
      const changed: Prediction = {
        ...prediction(player, event),
        podium: {
          first: event.athleteIds[2]!,
          second: event.athleteIds[1]!,
          third: event.athleteIds[0]!,
        },
      };

      expect(await player.predictions.save(changed)).toBe("saved");

      expect(await player.predictions.find(player.userId, event.eventId)).toEqual(changed);
    });

    it("tells the athlete to replace in my podium, until it is completed (#3050)", async () => {
      const w = await world();
      const [player, other] = [await w.newPlayer(), await w.newPlayer()];
      const event = w.openEvents[0]!;
      const [a, b, c, d] = event.athleteIds as [string, string, string, string];
      const podium = (first: string): Prediction => ({
        userId: player.userId,
        eventId: event.eventId,
        podium: { first, second: b, third: c },
      });
      await player.predictions.save(podium(a));
      await other.predictions.save({ ...podium(d), userId: other.userId });
      expect(await player.predictions.listGaps(player.userId)).toEqual([]);

      w.withdraw(event.eventId, a);

      expect(await player.predictions.listGaps(player.userId)).toEqual([
        {
          eventId: event.eventId,
          athleteId: a,
          name: expect.stringMatching(/./),
          reason: "withdrawn",
        },
      ]);
      expect(await other.predictions.listGaps(other.userId)).toEqual([]);
      expect(await player.predictions.save(podium(d))).toBe("saved");
      expect(await player.predictions.listGaps(player.userId)).toEqual([]);
    });

    it("lists only the player's own predictions of the competition", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const other = await w.newPlayer();
      await player.predictions.save(prediction(player, w.openEvents[0]!));
      await player.predictions.save(prediction(player, w.openEvents[1]!));
      await other.predictions.save(prediction(other, w.openEvents[0]!));

      const mine = await player.predictions.listForCompetition(player.userId, w.competitionSlug);

      expect(mine.map((p) => p.eventId).sort()).toEqual(
        [w.openEvents[0]!.eventId, w.openEvents[1]!.eventId].sort(),
      );
    });

    it("accepts a prediction from a player in no league (decision of 9 Nov 2026, #375)", async () => {
      const w = await world();
      const loner = await w.newPlayerWithoutLeague();

      expect(await loner.predictions.save(prediction(loner, w.openEvents[0]!))).toBe("saved");
      expect(await loner.predictions.find(loner.userId, w.openEvents[0]!.eventId)).not.toBeNull();
    });

    it("refuses a prediction on a locked event", async () => {
      const w = await world();
      const player = await w.newPlayer();

      expect(await player.predictions.save(prediction(player, w.lockedEvent))).toBe("locked");
    });

    it("refuses an athlete who is not on the start list", async () => {
      const w = await world();
      const player = await w.newPlayer();
      const event = w.openEvents[0]!;
      const wanted = prediction(player, event);
      wanted.podium.second = event.outsiderId;

      expect(await player.predictions.save(wanted)).toBe("athlete_not_in_event");
    });

    it("refuses a round before the final as not open yet", async () => {
      const w = await world();
      const player = await w.newPlayer();

      expect(await player.predictions.save(prediction(player, w.semiFinal))).toBe(
        "round_not_ready",
      );
      expect(await player.predictions.find(player.userId, w.semiFinal.eventId)).toBeNull();
    });
  });
}
