import { describe, expect, it } from "vitest";

import type { ManagerLeagueRepository } from "@/application/manager-leagues";
import type { RoundRules } from "@/domain/manager-round";

import { TEST_OUTFIT } from "./test-player";

/**
 * Two players, 10 competitions a league can be created with (first one first, far ahead; the first
 * one in Oslo, of level « continental-tour-gold », the others without city nor level), and a
 * way to change the budget or the rounds of the rules in force (then put it back).
 */
export type ManagerLeagueWorld = {
  competitionIds: string[];
  creator: ManagerLeagueRepository;
  creatorId: string;
  other: ManagerLeagueRepository;
  setBudget: (budget: number) => Promise<void>;
  /** Changes the round durations of the rules in force (then put back by `restore`). */
  setRounds: (rounds: RoundRules) => Promise<void>;
  /** Opens the mercato of a league, whatever its players: nobody joins any more. */
  openMercato: (leagueId: string) => Promise<void>;
  /** `other` is gone from a league: their account deleted, or removed by an admin. */
  removeOther: (leagueId: string) => Promise<void>;
  /**
   * One more eligible competition, before the others, still « upcoming » whatever its days (#2818);
   * `start` moves its first event into the past.
   */
  earlyCompetition: () => Promise<{ id: string; start: () => Promise<void> }>;
  restore: () => Promise<void>;
};

/** Contract of the ManagerLeagueRepository port, run against the in-memory fake AND Supabase. */
export function managerLeagueRepositoryContract(
  name: string,
  world: () => Promise<ManagerLeagueWorld>,
) {
  describe(`ManagerLeagueRepository contract: ${name}`, () => {
    it("creates a league its creator is in, with the rules in force kept at creation", async () => {
      const w = await world();
      try {
        await w.setBudget(120);
        const created = await w.creator.create(
          "Les Perchistes",
          true,
          w.competitionIds.slice(0, 6),
          4,
        );
        if (typeof created === "string") throw new Error("the league is created");
        await w.setBudget(300);

        const league = await w.creator.find(created.id);
        expect(league).toMatchObject({
          name: "Les Perchistes",
          isPublic: true,
          ownerId: w.creatorId,
          memberCount: 1,
          participants: [{ userId: w.creatorId, outfit: TEST_OUTFIT }],
        });
        expect(league?.rules.budget).toBe(120);
        expect((await w.creator.listMine()).map((l) => l.id)).toContain(created.id);
        // Another player does not see it (joining is #420).
        expect(await w.other.find(created.id)).toBeNull();
        expect((await w.other.listMine()).map((l) => l.id)).not.toContain(created.id);
      } finally {
        await w.restore();
      }
    });

    it("lets a player join a private league with its code, not in one tap", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Haies Basses",
        false,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;

      expect(await w.other.joinPublic(created.id)).toEqual({ outcome: "unknown" });
      expect((await w.other.listPublic()).map((l) => l.id)).not.toContain(created.id);
      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });
      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });
      expect((await w.creator.find(created.id))?.memberCount).toBe(2);
      expect(await w.other.join("ZZZZZZ")).toEqual({ outcome: "unknown" });
    });

    it("lists a public league with places, joined in one tap until the mercato opens", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Relayeurs",
        true,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string") throw new Error("the league is created");

      expect(await w.other.listPublic()).toContainEqual({
        id: created.id,
        name: "Les Relayeurs",
        memberCount: 1,
        target: 4,
        season: { players: 4, legs: 2, duelDays: 6, bonusDays: 0 },
      });
      expect(await w.other.joinPublic(created.id)).toEqual({
        outcome: "joined",
        leagueId: created.id,
      });
      expect((await w.other.listPublic()).map((l) => l.id)).not.toContain(created.id);

      const late = await w.creator.create(
        "Les Retardataires",
        true,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof late === "string") throw new Error("the league is created");
      await w.openMercato(late.id);
      expect((await w.creator.find(late.id))?.mercato.openedAt).not.toBeNull();
      expect((await w.other.listPublic()).map((l) => l.id)).not.toContain(late.id);
      expect(await w.other.joinPublic(late.id)).toEqual({ outcome: "mercato_open" });
    });

    it("gives a private league the 5 jokers its creator chose, shown before joining", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Perchistes",
        false,
        w.competitionIds.slice(0, 6),
        4,
        ["scout", "captain", "coaching", "false_start", "personal_best"],
      );
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;

      expect((await w.other.inviteStatus(code)).jokers).toEqual([
        "captain",
        "false_start",
        "coaching",
        "personal_best",
        "scout",
      ]);
      expect(
        await w.creator.create("Les Six", false, w.competitionIds.slice(0, 6), 4, [
          "scout",
          "captain",
          "coaching",
          "false_start",
          "personal_best",
          "home_advantage",
        ]),
      ).toBe("jokers_refused");
    });

    it("lets the creator change the jokers until the mercato opens, and nobody else", async () => {
      const w = await world();
      const created = await w.creator.create("Les Haies", false, w.competitionIds.slice(0, 6), 4);
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;
      const five = ["captain", "false_start", "coaching", "personal_best", "scout"] as const;

      expect(await w.other.setJokers(created.id, [...five])).toBe("not_owner");
      expect(await w.creator.setJokers(created.id, [...five])).toBe("set");
      expect((await w.other.inviteStatus(code)).jokers).toEqual(five);
      expect(await w.creator.newJokers(created.id)).toEqual([]);
      expect(
        await w.creator.setJokers(created.id, ["captain", "false_start", "coaching", "scout"]),
      ).toBe("jokers_refused");
      await w.openMercato(created.id);
      expect(await w.creator.setJokers(created.id, [...five])).toBe("frozen");
    });

    it("gives a public league its fixed set, whatever is sent", async () => {
      const w = await world();
      const created = await w.creator.create("Les Publics", true, w.competitionIds.slice(0, 6), 4);
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;

      expect((await w.other.inviteStatus(code)).jokers).toEqual([
        "false_start",
        "home_advantage",
        "personal_best",
        "scout",
      ]);
      expect(
        await w.creator.create("Les Autres", true, w.competitionIds.slice(0, 6), 4, [
          "captain",
          "extended_bench",
          "coaching",
          "home_advantage",
          "express_transfer",
        ]),
      ).toBe("jokers_refused");
      expect(
        await w.creator.setJokers(created.id, [
          "captain",
          "extended_bench",
          "coaching",
          "home_advantage",
          "express_transfer",
        ]),
      ).toBe("frozen");
    });

    it("tells an invited player whether the code still lets them in", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Sauteurs",
        false,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;

      expect(await w.other.inviteStatus(code)).toEqual({
        status: "open",
        season: { players: 4, legs: 2, duelDays: 6, bonusDays: 0 },
        // The proposed selection (#2212), in the order of the catalogue.
        jokers: ["captain", "extended_bench", "coaching", "home_advantage", "express_transfer"],
      });
      expect((await w.other.inviteStatus("ZZZZZZ")).status).toBe("unknown");
      await w.openMercato(created.id);
      expect((await w.other.inviteStatus(code)).status).toBe("mercato_open");
      expect(await w.other.join(code)).toEqual({ outcome: "mercato_open" });
      // A participant tapping the link again is simply taken to the league.
      expect((await w.creator.inviteStatus(code)).status).toBe("open");
    });

    it("offers the competitions a league can be created with, and refuses fewer than N − 1", async () => {
      const w = await world();
      const available = (await w.creator.availableCompetitions()).map((c) => c.id);
      expect(available).toEqual(expect.arrayContaining(w.competitionIds));

      expect(await w.creator.create("Les Marcheurs", false, w.competitionIds.slice(0, 4), 6)).toBe(
        "competitions_refused",
      );
      expect(await w.creator.create("Les Marcheurs", false, w.competitionIds, 5)).toBe(
        "players_refused",
      );
      expect(
        await w.creator.create(
          "Les Marcheurs",
          false,
          [...w.competitionIds.slice(0, 5), "00000000-0000-0000-0000-000000000000"],
          4,
        ),
      ).toBe("competitions_refused");
    });

    it("no longer offers a competition once it has started, and refuses it", async () => {
      const w = await world();
      try {
        const early = await w.earlyCompetition();
        const offered = async () => (await w.creator.availableCompetitions()).map((c) => c.id);
        expect(await offered()).toContain(early.id);
        const four = [early.id, ...w.competitionIds.slice(0, 3)];
        const created = await w.creator.create("Les Partants", false, four, 4);
        if (typeof created === "string") throw new Error("the league is created");

        await early.start();
        expect(await offered()).not.toContain(early.id);
        expect(await w.creator.create("Les Retardataires", false, four, 4)).toBe(
          "competitions_refused",
        );

        // The league that had it: it leaves with the next change, and does not count any more.
        const chosen = async () =>
          (await w.creator.find(created.id))?.competitions.map((c) => c.id);
        expect(await chosen()).toEqual(four);
        expect(await w.creator.setCompetitions(created.id, four.slice(0, 3), 4)).toBe(
          "competitions_refused",
        );
        expect(await w.creator.setCompetitions(created.id, four, 4)).toBe("set");
        expect(await chosen()).toEqual(w.competitionIds.slice(0, 3));
        // Once out, it cannot come back.
        expect(await w.creator.setCompetitions(created.id, four, 4)).toBe("competitions_refused");
      } finally {
        await w.restore();
      }
    });

    it("tells the city, scope, venue and level of each competition for the picker", async () => {
      const w = await world();
      const first = (await w.creator.availableCompetitions()).find(
        (c) => c.id === w.competitionIds[0],
      );
      expect(first).toMatchObject({
        city: "Oslo",
        scope: "international",
        venue: "outdoor",
        level: "continental-tour-gold",
      });
      const second = (await w.creator.availableCompetitions()).find(
        (c) => c.id === w.competitionIds[1],
      );
      expect(second).toMatchObject({ city: null, level: null });
    });

    it("keeps the players its creator chose, and the competitions first one first", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Hurdlers",
        false,
        [...w.competitionIds.slice(0, 8)].reverse(),
        6,
      );
      if (typeof created === "string") throw new Error("the league is created");
      const league = await w.creator.find(created.id);
      expect(league?.mercato.target).toBe(6);
      expect(league?.competitions.map((c) => c.id)).toEqual(w.competitionIds.slice(0, 8));

      // 4 players over the 10 competitions; then 3 competitions while 2 players are in.
      expect(await w.creator.setCompetitions(created.id, w.competitionIds, 4)).toBe("set");
      expect((await w.creator.find(created.id))?.mercato.target).toBe(4);
      const code = (await w.creator.find(created.id))!.inviteCode;
      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });
      expect(await w.other.setCompetitions(created.id, w.competitionIds, 10)).toBe("not_owner");
      expect(await w.creator.setCompetitions(created.id, w.competitionIds, 7)).toBe(
        "players_refused",
      );
      expect(await w.creator.setCompetitions(created.id, w.competitionIds.slice(0, 2), 4)).toBe(
        "competitions_refused",
      );
      expect(await w.creator.setCompetitions(created.id, w.competitionIds.slice(0, 3), 4)).toBe(
        "set",
      );
      expect((await w.creator.find(created.id))?.competitions).toHaveLength(3);
      await w.openMercato(created.id);
      expect(await w.creator.setCompetitions(created.id, w.competitionIds, 4)).toBe("mercato_open");
    });

    it("keeps the mercato its creator sets, and lets them launch it once the players are in", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Lanceurs de Poids",
        false,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;
      expect((await w.creator.find(created.id))?.mercato).toEqual({
        target: 4,
        startsAt: null,
        openedAt: null,
        closedAt: null,
        roundMode: "auto",
        closedRounds: [],
        legs: null,
        emptyTeams: 0,
      });

      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });
      expect(
        await w.creator.setMercato(created.id, {
          startsAt: "2027-01-10T19:00:00.000Z",
          rounds: { mode: "custom", firstHours: 48, nextHours: 12 },
        }),
      ).toBe("set");
      const set = await w.creator.find(created.id);
      expect(set?.mercato).toEqual({
        target: 4,
        startsAt: "2027-01-10T19:00:00.000Z",
        openedAt: null,
        closedAt: null,
        roundMode: "custom",
        closedRounds: [],
        legs: null,
        emptyTeams: 0,
      });
      expect(set?.rules.rounds).toEqual({ firstHours: 48, longRounds: 1, nextHours: 12 });

      expect(
        await w.other.setMercato(created.id, { startsAt: null, rounds: { mode: "auto" } }),
      ).toBe("not_owner");
      expect(await w.other.launchMercato(created.id)).toBe("not_owner");
      // With 2 players out of 4, the creator cannot launch either.
      expect(await w.creator.launchMercato(created.id)).toBe("players_missing");
      await w.openMercato(created.id);
      expect(await w.creator.launchMercato(created.id)).toBe("mercato_open");
      expect(
        await w.creator.setMercato(created.id, { startsAt: null, rounds: { mode: "auto" } }),
      ).toBe("mercato_open");
    });

    it("keeps the rounds of an automatic league until its creator goes custom and back", async () => {
      const w = await world();
      const before = { firstHours: 48, longRounds: 1, nextHours: 24 };
      const after = { firstHours: 12, longRounds: 1, nextHours: 6 };
      try {
        await w.setRounds(before);
        const created = await w.creator.create(
          "Les Tours Gardés",
          false,
          w.competitionIds.slice(0, 6),
          4,
        );
        if (typeof created === "string") throw new Error("the league is created");
        await w.setRounds(after);

        // Only the start changes: the durations stay (#2627).
        const startsAt = "2027-01-10T19:00:00.000Z";
        await w.creator.setMercato(created.id, { startsAt, rounds: { mode: "auto" } });
        const kept = await w.creator.find(created.id);
        expect(kept?.mercato.startsAt).toBe(startsAt);
        expect(kept?.rules.rounds).toEqual(before);

        await w.creator.setMercato(created.id, {
          startsAt,
          rounds: { mode: "custom", firstHours: 72, nextHours: 72 },
        });
        await w.creator.setMercato(created.id, { startsAt, rounds: { mode: "auto" } });
        expect((await w.creator.find(created.id))?.rules.rounds).toEqual(after);
      } finally {
        await w.restore();
      }
    });

    it("lets a participant leave before the mercato, then come back with the code", async () => {
      const w = await world();
      const created = await w.creator.create(
        "Les Demi-Fondeurs",
        false,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;
      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });

      expect(await w.creator.leave(created.id)).toBe("owner");
      expect(await w.other.leave(created.id)).toBe("left");
      // A second tap changes nothing.
      expect(await w.other.leave(created.id)).toBe("left");
      expect(await w.other.find(created.id)).toBeNull();
      expect((await w.other.listMine()).map((l) => l.id)).not.toContain(created.id);
      expect((await w.creator.find(created.id))?.memberCount).toBe(1);

      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });
      expect((await w.creator.find(created.id))?.memberCount).toBe(2);

      await w.openMercato(created.id);
      expect(await w.other.leave(created.id)).toBe("mercato_open");
      expect((await w.creator.find(created.id))?.memberCount).toBe(2);
    });

    it("counts an empty team for a participant gone once the mercato is open", async () => {
      const w = await world();
      const created = await w.creator.create("Les Haies", false, w.competitionIds.slice(0, 6), 4);
      if (typeof created === "string") throw new Error("the league is created");
      const code = (await w.creator.find(created.id))!.inviteCode;
      await w.other.join(code);
      await w.removeOther(created.id);
      expect((await w.creator.find(created.id))?.mercato.emptyTeams).toBe(0);

      await w.other.join(code);
      await w.openMercato(created.id);
      await w.removeOther(created.id);
      const league = await w.creator.find(created.id);
      expect(league?.memberCount).toBe(1);
      expect(league?.mercato.emptyTeams).toBe(1);
    });

    it("lets the creator delete a league before the mercato, and nobody else", async () => {
      const w = await world();
      const kept = await w.other.create("Les Sauteurs", false, w.competitionIds.slice(0, 6), 4);
      const created = await w.creator.create(
        "Les Lanceurs",
        false,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string" || typeof kept === "string") {
        throw new Error("the leagues are created");
      }
      const code = (await w.creator.find(created.id))!.inviteCode;
      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });

      expect(await w.other.remove(created.id)).toBe("not_owner");
      await w.openMercato(created.id);
      expect(await w.creator.remove(created.id)).toBe("mercato_open");
      expect((await w.creator.find(created.id))?.memberCount).toBe(2);
    });

    it("deletes a league before its mercato: gone from every list, its code dead", async () => {
      const w = await world();
      const kept = await w.other.create("Les Sauteurs", false, w.competitionIds.slice(0, 6), 4);
      const created = await w.creator.create(
        "Les Lanceurs",
        false,
        w.competitionIds.slice(0, 6),
        4,
      );
      if (typeof created === "string" || typeof kept === "string") {
        throw new Error("the leagues are created");
      }
      const code = (await w.creator.find(created.id))!.inviteCode;
      expect(await w.other.join(code)).toEqual({ outcome: "joined", leagueId: created.id });

      expect(await w.creator.remove(created.id)).toBe("deleted");
      // A second tap changes nothing.
      expect(await w.creator.remove(created.id)).toBe("deleted");
      expect(await w.creator.find(created.id)).toBeNull();
      expect((await w.other.listMine()).map((l) => l.id)).toEqual([kept.id]);
      expect((await w.other.join(code)).outcome).not.toBe("joined");
    });

    it("refuses a banned name", async () => {
      const w = await world();
      expect(await w.creator.create("Ligue FFA", false, w.competitionIds.slice(0, 6), 4)).toBe(
        "banned",
      );
    });
  });
}
