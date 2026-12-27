import { describe, expect, it } from "vitest";

import type { EventCancellationRepository } from "@/application/cancel-event";
import type { Cancellation } from "@/domain/event-cancellation";

export type EventCancellationWorld = {
  admin: EventCancellationRepository;
  player: EventCancellationRepository;
  /** The competition of the three events below, with no other. */
  competitionSlug: string;
  /** A final predicted by one player, with one joker on it. */
  predicted: { id: string; slug: string };
  /** A final with its result. */
  withResult: { slug: string };
  heat: { slug: string };
  /** What the players read of the event. */
  read(slug: string): Promise<Cancellation | null>;
};

/** Contract of the EventCancellationRepository port (#2302), run against the fake AND Supabase. */
export function eventCancellationContract(
  name: string,
  world: () => Promise<EventCancellationWorld>,
) {
  describe(`EventCancellationRepository contract: ${name}`, () => {
    it("cancels a predicted final, once, and restores it", async () => {
      const w = await world();
      const { id, slug } = w.predicted;
      const effects = { players: 1, jokers: 1, teams: 0 };
      expect(await w.admin.effects(id)).toEqual(effects);

      const flooded = { reason: "other", note: "Piste inondée" } as const;
      expect(await w.admin.cancel(slug, flooded)).toBe("cancelled");
      expect(await w.admin.cancel(slug, { reason: "weather", note: null })).toBe("already");
      expect(await w.read(slug)).toEqual(flooded);
      expect(await w.admin.effects(id)).toEqual(effects);

      expect(await w.admin.restore(slug)).toBe("restored");
      expect(await w.admin.restore(slug)).toBe("restored");
      expect(await w.read(slug)).toBeNull();
    });

    it("refuses a heat, an event with a result and an unknown one", async () => {
      const w = await world();
      const weather = { reason: "weather", note: null } as const;
      expect(await w.admin.cancel(w.heat.slug, weather)).toBe("invalid");
      expect(await w.admin.cancel(w.withResult.slug, weather)).toBe("has_result");
      expect(await w.admin.cancel("no-such-event", weather)).toBe("unknown");
      expect(await w.admin.restore("no-such-event")).toBe("unknown");
      expect(await w.admin.effects(crypto.randomUUID())).toBe("unknown");
    });

    it("cancels the finals left of a competition at once, once (#2383)", async () => {
      const { admin, competitionSlug, predicted, withResult, heat, read } = await world();
      expect(await admin.restEffects(competitionSlug)).toEqual({
        finals: 1,
        jokers: 1,
        unchanged: 1,
      });
      const storm = { reason: "other", note: "Orage de grêle" } as const;
      expect(await admin.cancelRest(competitionSlug, storm)).toBe(1);
      expect(await read(predicted.slug)).toEqual(storm);
      expect(await read(withResult.slug)).toBeNull();
      expect(await read(heat.slug)).toBeNull();
      expect(await admin.restEffects(competitionSlug)).toEqual({
        finals: 0,
        jokers: 0,
        unchanged: 2,
      });
      expect(await admin.cancelRest(competitionSlug, { reason: "weather", note: null })).toBe(0);
      expect(await admin.restEffects("no-such-competition")).toBe("unknown");
      expect(await admin.cancelRest("no-such-competition", storm)).toBe("unknown");
    });

    it("refuses a player", async () => {
      const w = await world();
      const weather = { reason: "weather", note: null } as const;
      expect(await w.player.restEffects(w.competitionSlug)).toBe("not_admin");
      expect(await w.player.cancelRest(w.competitionSlug, weather)).toBe("not_admin");
      const { id, slug } = w.predicted;
      expect(await w.player.effects(id)).toBe("not_admin");
      expect(await w.player.cancel(slug, { reason: "weather", note: null })).toBe("not_admin");
      expect(await w.player.restore(slug)).toBe("not_admin");
      expect(await w.read(slug)).toBeNull();
    });
  });
}
