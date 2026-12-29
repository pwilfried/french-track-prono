import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import type { LeagueJokerPlay, LeagueJokerRepository } from "@/application/league-jokers";
import type { PredictionJoker } from "@/domain/league-jokers";

/** The plays without when they were put down: each adapter has its own clock. */
const seen = (plays: LeagueJokerPlay[]) =>
  plays.map((p) => {
    const copy = { ...p };
    delete copy.playedAt;
    return copy;
  });

/**
 * A league of its own created by Anna, with Bob, every joker, counting three open events: Anna's
 * predictions of `first` and `second` are added to the league, the one of `third` is not. Cleo is
 * not in the league; Bob predicted nothing. The events are 100 m. `lock` locks an event, `national` makes the competition
 * a national one (#1248). `crowd` adds members to the league who each predicted the event
 * (podium: the first three athletes of the start list, as Anna's), for the spy (#1518).
 */
export type LeagueJokerWorld = {
  leagueId: string;
  annaId: string;
  bobId: string;
  first: string;
  second: string;
  third: string;
  anna: LeagueJokerRepository;
  bob: LeagueJokerRepository;
  cleo: LeagueJokerRepository;
  /** An admin, in no league. */
  admin: LeagueJokerRepository;
  lock: (eventId: string) => void;
  national: () => void;
  crowd: (eventId: string, count: number) => void;
  /**
   * A joker of its own in the catalogue and in the league, gone after the test: stopping a real one
   * would take it from the other tests of the shared database. `forward`: 10 seconds go by.
   */
  spare: { joker: PredictionJoker; add: () => void; drop: () => void; forward: () => void };
};

/** Contract of the LeagueJokerRepository port (#1090), run against the in-memory fake AND Supabase. */
export function leagueJokerContract(name: string, world: () => Promise<LeagueJokerWorld>) {
  describe(`LeagueJokerRepository contract: ${name}`, () => {
    it("lists the nine jokers of the prediction leagues, and only an admin turns one off", async () => {
      const w = await world();

      expect((await w.anna.catalogue("predictions")).map((j) => j.joker)).toEqual([
        "double",
        "all_or_nothing",
        "safety_net",
        "spy",
        "outsider",
        "sabotage",
        "mirror",
        "chrono",
        "cocorico",
      ]);
      expect(await w.anna.setActive("predictions", "double", false)).toBe("not_admin");
    });

    it("gives the figures of every joker to an admin only (#1312)", async () => {
      const w = await world();
      await w.anna.play(w.leagueId, w.first, "double");
      w.lock(w.first);

      expect(await w.anna.stats("predictions")).toBe("not_admin");

      const stats = await w.admin.stats("predictions");
      if (stats === "not_admin") throw new Error("the admin reads the figures");
      expect(stats.map((s) => s.joker)).toEqual(
        (await w.admin.catalogue("predictions")).map((j) => j.joker),
      );
      // The database is shared with the other tests: at least this league and this card.
      const double = stats.find((s) => s.joker === "double")!;
      expect(double.leagues).toBeGreaterThanOrEqual(1);
      expect(double.others).toBeGreaterThanOrEqual(1);
      expect(double.played).toBeGreaterThanOrEqual(1);
      expect(double.playedLeagues).toBeGreaterThanOrEqual(1);
    });

    it("plays a joker once when two tabs play it at the same time (#2367)", async () => {
      const w = await world();
      const both = await Promise.all([
        w.anna.play(w.leagueId, w.first, "double"),
        w.anna.play(w.leagueId, w.second, "double"),
      ]);
      expect(both.sort()).toEqual(["done", "not_available"]);
      expect(await w.anna.plays(w.leagueId)).toHaveLength(1);
    });

    it("reads the jokers the league received", async () => {
      const w = await world();

      expect((await w.anna.leagueJokers(w.leagueId)).sort()).toEqual([
        "all_or_nothing",
        "chrono",
        "cocorico",
        "double",
        "mirror",
        "outsider",
        "sabotage",
        "safety_net",
        "spy",
      ]);
    });

    it("lets the creator change the 5 jokers until the first lock, and takes the cards out of the podiums (#2043)", async () => {
      const w = await world();
      const chaos = ["double", "all_or_nothing", "sabotage", "mirror", "chrono"] as const;
      expect(await w.anna.play(w.leagueId, w.first, "safety_net")).toBe("done");
      expect(await w.anna.jokersEditable(w.leagueId)).toBe(true);
      // The league has every joker: none turned on since is left to offer.
      expect(await w.anna.newJokers(w.leagueId)).toEqual([]);
      expect(await w.bob.newJokers(w.leagueId)).toEqual([]);
      expect(await w.cleo.newJokers(w.leagueId)).toEqual([]);

      expect(await w.bob.setLeagueJokers(w.leagueId, chaos)).toBe("not_owner");
      expect(await w.cleo.setLeagueJokers(w.leagueId, chaos)).toBe("not_owner");
      expect(await w.cleo.jokersEditable(w.leagueId)).toBe(false);
      expect(await w.anna.setLeagueJokers(w.leagueId, chaos.slice(0, 4))).toBe("invalid");
      expect(await w.anna.setLeagueJokers(w.leagueId, chaos)).toBe("saved");
      // Saved just now: nothing turned on since.
      expect(await w.anna.newJokers(w.leagueId)).toEqual([]);

      expect((await w.bob.leagueJokers(w.leagueId)).sort()).toEqual([...chaos].sort());
      expect(await w.anna.plays(w.leagueId)).toEqual([]);
      expect(await w.anna.play(w.leagueId, w.first, "safety_net")).toBe("not_available");

      w.lock(w.third);
      expect(await w.anna.jokersEditable(w.leagueId)).toBe(false);
      expect(await w.anna.newJokers(w.leagueId)).toEqual([]);
      expect(
        await w.anna.setLeagueJokers(w.leagueId, [
          "double",
          "all_or_nothing",
          "safety_net",
          "spy",
          "outsider",
        ]),
      ).toBe("frozen");
    });

    it("plays a joker once in the league, one per event", async () => {
      const w = await world();

      expect(await w.anna.play(w.leagueId, w.first, "double")).toBe("done");
      expect(await w.anna.play(w.leagueId, w.second, "double")).toBe("not_available");
      expect(await w.anna.play(w.leagueId, w.first, "safety_net")).toBe("done");
      expect(seen(await w.anna.plays(w.leagueId))).toEqual([
        { userId: w.annaId, eventId: w.first, joker: "safety_net" },
      ]);
      expect(await w.anna.remove(w.leagueId, w.first)).toBe("done");
      expect(await w.anna.plays(w.leagueId)).toEqual([]);
    });

    it("needs the prediction added to the league, the spy too, which stays once played", async () => {
      const w = await world();
      w.crowd(w.second, 3);

      expect(await w.anna.play(w.leagueId, w.third, "double")).toBe("not_in_league");
      expect(await w.anna.play(w.leagueId, w.third, "spy")).toBe("not_in_league");
      expect(await w.anna.play(w.leagueId, w.second, "spy")).toBe("done");
      expect(await w.anna.remove(w.leagueId, w.second)).toBe("spy_spent");
      expect((await w.anna.plays(w.leagueId)).map((p) => p.joker)).toEqual(["spy"]);
    });

    it("refuses the spy below 3 other predictions in the league, and keeps it in the hand", async () => {
      const w = await world();
      w.crowd(w.second, 2);

      expect(await w.anna.play(w.leagueId, w.second, "spy")).toBe("spy_too_early");
      expect(await w.anna.plays(w.leagueId)).toEqual([]);
      w.crowd(w.second, 1);
      expect(await w.anna.play(w.leagueId, w.second, "spy")).toBe("done");
    });

    it("gives the spy the most picked athlete per place, no count, and nothing to the others", async () => {
      const w = await world();
      w.crowd(w.second, 3);

      await expect(w.bob.spyTrend(w.leagueId, w.second)).rejects.toEqual(
        new UseCaseError("JOKER_NOT_AVAILABLE"),
      );
      await expect(w.cleo.spyTrend(w.leagueId, w.second)).rejects.toEqual(
        new UseCaseError("LEAGUE_NOT_FOUND"),
      );
      expect(await w.anna.play(w.leagueId, w.second, "spy")).toBe("done");
      const trend = await w.anna.spyTrend(w.leagueId, w.second);

      expect(trend.map((p) => Object.keys(p).sort())).toEqual([
        ["athleteId", "place"],
        ["athleteId", "place"],
        ["athleteId", "place"],
      ]);
      expect(trend.map((p) => p.place)).toEqual(["first", "second", "third"]);
      await expect(w.bob.spyTrend(w.leagueId, w.second)).rejects.toEqual(
        new UseCaseError("JOKER_NOT_AVAILABLE"),
      );
    });

    it("keeps the trend the spy took when it was played, whatever is predicted afterwards", async () => {
      const w = await world();
      w.crowd(w.second, 3);
      await w.anna.play(w.leagueId, w.second, "spy");
      const taken = await w.anna.spyTrend(w.leagueId, w.second);

      w.crowd(w.second, 1);
      expect(await w.anna.play(w.leagueId, w.second, "spy")).toBe("done");

      expect(await w.anna.spyTrend(w.leagueId, w.second)).toEqual(taken);
    });

    it("shows a joker to the other members once the event is locked, and fixes it", async () => {
      const w = await world();
      await w.anna.play(w.leagueId, w.first, "double");

      expect(await w.bob.plays(w.leagueId)).toEqual([]);
      w.lock(w.first);
      expect(seen(await w.bob.plays(w.leagueId))).toEqual([
        { userId: w.annaId, eventId: w.first, joker: "double" },
      ]);
      expect(await w.anna.play(w.leagueId, w.first, "outsider")).toBe("locked");
      expect(await w.anna.remove(w.leagueId, w.first)).toBe("locked");
    });

    it("aims a sabotage at another member, and hides who sabotaged until the points", async () => {
      const w = await world();

      expect(await w.anna.play(w.leagueId, w.first, "sabotage")).toBe("bad_target");
      expect(await w.anna.play(w.leagueId, w.first, "sabotage", w.annaId)).toBe("bad_target");
      expect(await w.anna.play(w.leagueId, w.first, "double", w.bobId)).toBe("bad_target");
      expect(await w.anna.play(w.leagueId, w.first, "sabotage", w.bobId)).toBe("done");
      expect(seen(await w.anna.plays(w.leagueId))).toEqual([
        { userId: w.annaId, eventId: w.first, joker: "sabotage", target: w.bobId },
      ]);
      w.lock(w.first);
      expect(await w.bob.plays(w.leagueId)).toEqual([]);
    });

    it("refuses the mirror to a member of the top 3", async () => {
      const w = await world();

      expect(await w.anna.play(w.leagueId, w.first, "mirror")).toBe("mirror_top");
    });

    it("puts a chrono down with a plausible mark of the discipline only (#1248)", async () => {
      const w = await world();

      expect(await w.anna.play(w.leagueId, w.first, "chrono")).toBe("bad_mark");
      expect(await w.anna.play(w.leagueId, w.first, "chrono", null, 0.5)).toBe("bad_mark");
      expect(await w.anna.play(w.leagueId, w.first, "double", null, 10.85)).toBe("bad_mark");
      expect(await w.anna.play(w.leagueId, w.first, "chrono", null, 10.85)).toBe("done");
      expect(await w.anna.play(w.leagueId, w.first, "chrono", null, 10.9)).toBe("done");
      expect(seen(await w.anna.plays(w.leagueId))).toEqual([
        { userId: w.annaId, eventId: w.first, joker: "chrono", mark: 10.9 },
      ]);
    });

    it("refuses the cocorico at a national competition (#1248)", async () => {
      const w = await world();
      w.national();

      expect(await w.anna.play(w.leagueId, w.first, "cocorico")).toBe("cocorico_off");
    });

    it("stops a joker everywhere after 10 seconds to cancel, then puts it back (#2378)", async () => {
      const w = await world();
      const { joker } = w.spare;
      const order = {
        reason: "bug",
        announcement: { title: "Retiré", subtitle: "Un bug" },
      } as const;
      const stop = async () => {
        const cuts = await w.admin.cuts("predictions");
        if (cuts === "not_admin") throw new Error("the admin reads the stops");
        return cuts.find((c) => c.joker === joker);
      };
      const inCatalogue = async () =>
        (await w.anna.catalogue("predictions")).find((j) => j.joker === joker)!;
      w.spare.add();
      try {
        const { activatedAt } = await inCatalogue();
        expect(await w.anna.play(w.leagueId, w.first, joker)).toBe("done");
        expect(await w.anna.cut("predictions", joker, order)).toBe("not_admin");
        expect(await w.anna.cuts("predictions")).toBe("not_admin");
        expect(await w.admin.cut("predictions", "nothing", order)).toBe("unknown");
        expect(
          await w.admin.cut("predictions", joker, {
            ...order,
            announcement: { title: " ", subtitle: "Un bug" },
          }),
        ).toBe("invalid");

        // Cancelled in time.
        expect(await w.admin.cut("predictions", joker, order)).toBe("planned");
        expect(await w.admin.cut("predictions", joker, order)).toBe("already_off");
        const waiting = (await stop())!;
        expect(waiting).toMatchObject({ reason: "bug", done: false, cards: 1 });
        expect(waiting.seconds).toBeGreaterThan(0);
        expect(waiting.seconds).toBeLessThanOrEqual(10);
        expect(await w.anna.cancelCut(waiting.id)).toBe("not_admin");
        expect(await w.anna.finishCut(waiting.id)).toBe("not_admin");
        expect(await w.admin.finishCut(waiting.id)).toBe("waiting");
        expect(await w.admin.cancelCut(waiting.id)).toBe("cancelled");
        expect(await stop()).toBeUndefined();

        // Stopped: the card not locked is given back, the hand no longer has the joker.
        expect(await w.admin.cut("predictions", joker, order)).toBe("planned");
        const { id } = (await stop())!;
        w.spare.forward();
        expect(await w.admin.cancelCut(id)).toBe("too_late");
        expect(await w.admin.finishCut(id)).toBe("done");
        expect(await w.admin.finishCut(id)).toBe("done");
        expect(await stop()).toMatchObject({ id, done: true, seconds: 0, cards: 1 });
        expect((await inCatalogue()).active).toBe(false);
        expect(await w.anna.leagueJokers(w.leagueId)).not.toContain(joker);
        expect(await w.anna.play(w.leagueId, w.first, joker)).toBe("not_available");
        expect(await w.admin.cut("predictions", joker, order)).toBe("already_off");

        // Back: in the league that had it, not as a new joker, and the card given back plays again.
        expect(await w.anna.restore("predictions", joker)).toBe("not_admin");
        expect(await w.admin.restore("predictions", joker)).toBe("saved");
        expect(await w.admin.restore("predictions", joker)).toBe("unknown");
        expect(await inCatalogue()).toMatchObject({ active: true, activatedAt });
        expect(await w.anna.leagueJokers(w.leagueId)).toContain(joker);
        expect(await w.anna.play(w.leagueId, w.second, joker)).toBe("done");
      } finally {
        w.spare.drop();
      }
    });

    it("lets nobody outside the league play there", async () => {
      const w = await world();

      expect(await w.cleo.play(w.leagueId, w.first, "double")).toBe("not_member");
      expect(await w.cleo.leagueJokers(w.leagueId)).toEqual([]);
    });
  });
}
