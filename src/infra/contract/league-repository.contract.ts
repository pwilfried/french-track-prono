import { describe, expect, it } from "vitest";

import type { LeagueRepository } from "@/application/leagues";

import { TEST_OUTFIT } from "./test-player";

export type LeaguePlayer = { userId: string; leagues: LeagueRepository };

/** Contract of the LeagueRepository port, run against the in-memory fake AND Supabase. */
export function leagueRepositoryContract(
  name: string,
  setup: () => Promise<{
    newPlayer: () => Promise<LeaguePlayer>;
    /** A competition under way. */
    competitionSlug: string;
    /** A competition still to come, for a league on several or added later. */
    comingCompetitionSlug: string;
    /** A finished competition, never offered to a league (#614). */
    finishedCompetitionSlug: string;
    /** A competition under way, every event locked: nothing left to predict, closed (#1202). */
    lockedCompetitionSlug: string;
    /** The admin excludes a member from the league ranking of the competition's season (#1316). */
    excludeFromSeason: (leagueId: string, userId: string, competitionSlug: string) => Promise<void>;
  }>,
) {
  describe(`LeagueRepository contract: ${name}`, () => {
    it("creates a league whose owner is the first member, with an easy invite code", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const owner = await newPlayer();

      const league = await owner.leagues.create("Les Foulées", [competitionSlug], false);

      expect(league.inviteCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
      expect(await owner.leagues.listMine()).toEqual([
        {
          id: league.id,
          name: "Les Foulées",
          inviteCode: league.inviteCode,
          ownerId: owner.userId,
          memberCount: 1,
          competitionSlugs: [competitionSlug],
          competitionAddedAt: { [competitionSlug]: expect.any(String) },
          isPublic: false,
        },
      ]);
    });

    it("creates a league on several competitions, each entered at its creation (#614)", async () => {
      const { newPlayer, competitionSlug, comingCompetitionSlug } = await setup();
      const owner = await newPlayer();
      const before = Date.now() - 60_000;

      const league = await owner.leagues.create(
        "Deux",
        [comingCompetitionSlug, competitionSlug],
        false,
      );

      const expected = [competitionSlug, comingCompetitionSlug].sort();
      expect(league.competitionSlugs).toEqual(expected);
      const mine = (await owner.leagues.listMine())[0]!;
      expect(mine.competitionSlugs).toEqual(expected);
      for (const slug of expected) {
        expect(Date.parse(mine.competitionAddedAt![slug]!)).toBeGreaterThan(before);
      }
    });

    it("refuses a league without competition or on a finished one (#614)", async () => {
      const { newPlayer, competitionSlug, finishedCompetitionSlug } = await setup();
      const owner = await newPlayer();

      await expect(owner.leagues.create("Vide", [], false)).rejects.toMatchObject({
        code: "LEAGUE_COMPETITION_REQUIRED",
      });
      await expect(
        owner.leagues.create("Finie", [competitionSlug, finishedCompetitionSlug], false),
      ).rejects.toMatchObject({ code: "COMPETITION_FINISHED" });
      expect(await owner.leagues.listMine()).toEqual([]);
    });

    it("lets its creator add a coming competition later, with its date of entry", async () => {
      const { newPlayer, competitionSlug, comingCompetitionSlug } = await setup();
      const owner = await newPlayer();
      const league = await owner.leagues.create("Plus tard", [competitionSlug], false);

      expect(await owner.leagues.addCompetition(league.id, comingCompetitionSlug)).toBe("added");
      const first = (await owner.leagues.listMine())[0]!.competitionAddedAt![comingCompetitionSlug];
      expect(await owner.leagues.addCompetition(league.id, comingCompetitionSlug)).toBe("added");

      const mine = (await owner.leagues.listMine())[0]!;
      expect(mine.competitionSlugs).toEqual([competitionSlug, comingCompetitionSlug].sort());
      expect(Number.isNaN(Date.parse(first!))).toBe(false);
      expect(mine.competitionAddedAt![comingCompetitionSlug]).toBe(first);
    });

    it("refuses a finished or unknown competition, and a player who is not the creator", async () => {
      const { newPlayer, competitionSlug, finishedCompetitionSlug, comingCompetitionSlug } =
        await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Club", [competitionSlug], false);
      await friend.leagues.join(league.inviteCode);

      expect(await owner.leagues.addCompetition(league.id, finishedCompetitionSlug)).toBe(
        "finished",
      );
      expect(await owner.leagues.addCompetition(league.id, "no-such-competition")).toBe("unknown");
      expect(await friend.leagues.addCompetition(league.id, comingCompetitionSlug)).toBe(
        "not_owner",
      );
      expect((await owner.leagues.listMine())[0]?.competitionSlugs).toEqual([competitionSlug]);
    });

    it("lists a public league, which a friend joins without the code", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const pub = await owner.leagues.create(
        `Publique ${crypto.randomUUID().slice(0, 8)}`,
        [competitionSlug],
        true,
      );
      const priv = await owner.leagues.create("Privée", [competitionSlug], false);
      expect(pub.isPublic).toBe(true);

      const listed = await friend.leagues.listPublic();
      expect(listed.find((l) => l.id === pub.id)).toEqual({
        id: pub.id,
        name: pub.name,
        memberCount: 1,
        competitionSlugs: [competitionSlug],
        createdAt: expect.any(String),
        lockedEvents: expect.any(Number),
      });
      expect(Number.isNaN(Date.parse(listed.find((l) => l.id === pub.id)!.createdAt))).toBe(false);
      expect(listed.some((l) => l.id === priv.id)).toBe(false);

      expect(await friend.leagues.joinPublic(pub.id)).toEqual({
        outcome: "joined",
        leagueId: pub.id,
      });
      expect(await friend.leagues.joinPublic(pub.id)).toEqual({
        outcome: "already_member",
        leagueId: pub.id,
      });
      expect(await friend.leagues.joinPublic(priv.id)).toEqual({ outcome: "unknown_code" });
    });

    it("closes a league to newcomers once nothing is left to predict, not to its members (#1202)", async () => {
      const { newPlayer, lockedCompetitionSlug } = await setup();
      const [owner, latecomer] = [await newPlayer(), await newPlayer()];
      const pub = await owner.leagues.create(
        `Partie ${crypto.randomUUID().slice(0, 8)}`,
        [lockedCompetitionSlug],
        true,
      );
      const priv = await owner.leagues.create("Déjà partie", [lockedCompetitionSlug], false);

      expect(await latecomer.leagues.inviteStatus(priv.inviteCode)).toBe("nothing_left");
      expect(await latecomer.leagues.join(priv.inviteCode)).toEqual({ outcome: "nothing_left" });
      expect(await latecomer.leagues.joinPublic(pub.id)).toEqual({ outcome: "nothing_left" });
      expect((await latecomer.leagues.listPublic()).some((l) => l.id === pub.id)).toBe(false);
      expect(await latecomer.leagues.listMine()).toEqual([]);

      expect(await owner.leagues.inviteStatus(priv.inviteCode)).toBe("member");
      expect(await owner.leagues.join(priv.inviteCode)).toEqual({
        outcome: "already_member",
        leagueId: priv.id,
      });
    });

    it("tells the invite page a league not started is open, and an unknown code unknown", async () => {
      const { newPlayer, comingCompetitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Pas encore", [comingCompetitionSlug], false);

      expect(await friend.leagues.inviteStatus(league.inviteCode)).toBe("open");
      expect(await friend.leagues.inviteStatus("ZZZZZZ")).toBe("unknown");
    });

    it("shows the jokers chosen by the creator behind the code, before joining (#2043)", async () => {
      const { newPlayer, comingCompetitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const chaos = await owner.leagues.create(
        "Chaos",
        [comingCompetitionSlug],
        false,
        [],
        ["chrono", "sabotage", "mirror", "double", "all_or_nothing"],
      );
      const classic = await owner.leagues.create("Classique", [comingCompetitionSlug], false);
      const pub = await owner.leagues.create(
        `Ouverte ${crypto.randomUUID().slice(0, 8)}`,
        [comingCompetitionSlug],
        true,
      );

      expect(await friend.leagues.inviteJokers(chaos.inviteCode)).toEqual([
        "double",
        "all_or_nothing",
        "sabotage",
        "mirror",
        "chrono",
      ]);
      expect(await friend.leagues.inviteJokers(classic.inviteCode)).toEqual([
        "double",
        "all_or_nothing",
        "safety_net",
        "spy",
        "outsider",
      ]);
      expect(await friend.leagues.inviteJokers(pub.inviteCode)).toEqual([
        "safety_net",
        "spy",
        "outsider",
        "cocorico",
      ]);
      expect(await friend.leagues.inviteJokers("ZZZZZZ")).toBeNull();
      expect(await friend.leagues.listMine()).toEqual([]);
    });

    it("refuses a league with a sixth joker (#2043)", async () => {
      const { newPlayer, comingCompetitionSlug } = await setup();
      const owner = await newPlayer();

      await expect(
        owner.leagues.create(
          "Six",
          [comingCompetitionSlug],
          false,
          [],
          ["double", "all_or_nothing", "safety_net", "spy", "outsider", "chrono"],
        ),
      ).rejects.toMatchObject({ code: "LEAGUE_JOKERS_INVALID" });
      expect(await owner.leagues.listMine()).toEqual([]);
    });

    it("refuses a banned name for a public league", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const owner = await newPlayer();

      await expect(
        owner.leagues.create("Ligue officielle", [competitionSlug], true),
      ).rejects.toMatchObject({
        code: "LEAGUE_NAME_BANNED",
      });
    });

    it("creates a league limited to families; its creator adds one, never removes any (#613)", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Sprint 613", [competitionSlug], true, [
        "sprint",
        "hurdles",
      ]);
      expect(league.families).toEqual([
        { family: "sprint", addedAt: null },
        { family: "hurdles", addedAt: null },
      ]);
      await friend.leagues.joinPublic(league.id);

      expect(await friend.leagues.addFamily(league.id, "throws")).toBe("not_owner");
      expect(await owner.leagues.addFamily(league.id, "throws")).toBe("added");
      expect(await owner.leagues.addFamily(league.id, "sprint")).toBe("added");

      const seen = (await friend.leagues.listMine()).find((l) => l.id === league.id)!;
      expect(seen.families!.map((f) => [f.family, f.addedAt === null])).toEqual([
        ["sprint", true],
        ["hurdles", true],
        ["throws", false],
      ]);
      expect(Number.isNaN(Date.parse(seen.families![2]!.addedAt!))).toBe(false);
      const listed = (await newPlayer()).leagues.listPublic();
      expect((await listed).find((l) => l.id === league.id)?.families).toEqual([
        "sprint",
        "hurdles",
        "throws",
      ]);
    });

    it("adds no family to a league on all events", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const owner = await newPlayer();
      const league = await owner.leagues.create("Tout 613", [competitionSlug], false, []);

      expect(await owner.leagues.addFamily(league.id, "throws")).toBe("all_events");
      expect((await owner.leagues.listMine())[0]!.families).toBeUndefined();
    });

    it("refuses to join with a code after ten wrong codes", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, guesser] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Cible", [competitionSlug], false);

      for (let i = 0; i < 10; i += 1) {
        expect(await guesser.leagues.join(`WRNG${String(i).padStart(2, "2")}`)).toEqual({
          outcome: "unknown_code",
        });
      }

      expect(await guesser.leagues.join(league.inviteCode)).toEqual({ outcome: "too_many" });
    });

    it("lets a friend join with the code, once", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Club", [competitionSlug], false);

      expect(await friend.leagues.join(league.inviteCode)).toEqual({
        outcome: "joined",
        leagueId: league.id,
      });
      expect(await friend.leagues.join(league.inviteCode)).toEqual({
        outcome: "already_member",
        leagueId: league.id,
      });

      const members = (await owner.leagues.members(league.id))!;
      expect(members.map((m) => m.userId).sort()).toEqual([owner.userId, friend.userId].sort());
      expect(members.map((m) => m.outfit)).toEqual([TEST_OUTFIT, TEST_OUTFIT]);
    });

    it("tells the members which competitions an excluded member is out of, nothing more (#1316)", async () => {
      const { newPlayer, competitionSlug, excludeFromSeason } = await setup();
      const [owner, cheat] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Triche", [competitionSlug], false);
      await cheat.leagues.join(league.inviteCode);

      await excludeFromSeason(league.id, cheat.userId, competitionSlug);

      const members = (await owner.leagues.members(league.id))!;
      expect(members.find((m) => m.userId === cheat.userId)?.excludedFrom).toEqual([
        competitionSlug,
      ]);
      expect(members.find((m) => m.userId === owner.userId)?.excludedFrom).toBeUndefined();
    });

    it("refuses an unknown code", async () => {
      const { newPlayer } = await setup();
      const player = await newPlayer();

      expect(await player.leagues.join("ZZZZZZ")).toEqual({ outcome: "unknown_code" });
    });

    it("hides a league from a player who is not a member", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, stranger] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Privé", [competitionSlug], false);

      expect(await stranger.leagues.members(league.id)).toBeNull();
      expect(await stranger.leagues.listMine()).toEqual([]);
    });

    it("asks the owner to hand the league over before leaving, then lets him go", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Relais", [competitionSlug], false);
      await friend.leagues.join(league.inviteCode);

      expect(await owner.leagues.leave(league.id)).toBe("must_hand_over");
      expect(await friend.leagues.handOver(league.id, friend.userId)).toBe("not_owner");
      expect(await owner.leagues.handOver(league.id, crypto.randomUUID())).toBe("unknown_member");
      expect(await owner.leagues.handOver(league.id, friend.userId)).toBe("done");
      expect(await owner.leagues.leave(league.id)).toBe("left");

      expect((await friend.leagues.listMine())[0]).toMatchObject({
        ownerId: friend.userId,
        memberCount: 1,
      });
    });

    it("keeps a member who leaves in the league, gone, and lets them come back (#1202)", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Fidèles", [competitionSlug], false);
      await friend.leagues.join(league.inviteCode);

      expect(await friend.leagues.leave(league.id)).toBe("left");

      expect(await friend.leagues.members(league.id)).toBeNull();
      expect(await friend.leagues.listLeft()).toEqual([
        { id: league.id, name: "Fidèles", leftAt: expect.any(String) },
      ]);
      const gone = (await owner.leagues.members(league.id))!.find(
        (m) => m.userId === friend.userId,
      );
      expect(gone).toMatchObject({ leftAt: expect.any(String) });
      expect(gone?.removed).toBeUndefined();
      expect((await owner.leagues.listMine())[0]!.memberCount).toBe(1);

      expect(await friend.leagues.rejoin(league.id)).toEqual({
        outcome: "joined",
        leagueId: league.id,
      });
      const back = (await owner.leagues.members(league.id))!.find(
        (m) => m.userId === friend.userId,
      );
      expect(back?.leftAt).toBeUndefined();
      expect(back?.absences).toHaveLength(1);
      expect(await friend.leagues.listLeft()).toEqual([]);
    });

    it("lets the creator remove a member, who comes back with the new code only (#1202)", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const [owner, friend] = [await newPlayer(), await newPlayer()];
      const league = await owner.leagues.create("Tri", [competitionSlug], false);
      await friend.leagues.join(league.inviteCode);

      expect(await friend.leagues.removeMember(league.id, owner.userId)).toBe("not_owner");
      expect(await owner.leagues.removeMember(league.id, owner.userId)).toBe("owner");
      expect(await owner.leagues.removeMember(league.id, crypto.randomUUID())).toBe(
        "unknown_member",
      );
      expect(await owner.leagues.removeMember(league.id, friend.userId)).toBe("removed");

      expect(
        (await owner.leagues.members(league.id))!.find((m) => m.userId === friend.userId),
      ).toMatchObject({ leftAt: expect.any(String), removed: true });
      expect(await friend.leagues.listLeft()).toEqual([]);
      expect(await friend.leagues.rejoin(league.id)).toEqual({ outcome: "unknown_code" });

      expect(await friend.leagues.changeCode(league.id)).toEqual({ outcome: "not_owner" });
      const changed = await owner.leagues.changeCode(league.id);
      expect(changed.outcome).toBe("changed");
      expect(await friend.leagues.join(league.inviteCode)).toEqual({ outcome: "unknown_code" });
      const code = changed.outcome === "changed" ? changed.code : "";
      expect(await friend.leagues.join(code)).toEqual({ outcome: "joined", leagueId: league.id });
    });

    it("lets only the admin close a league, then reopen it", async () => {
      const { newPlayer, comingCompetitionSlug } = await setup();
      const owner = await newPlayer();
      const friend = await newPlayer();
      const league = await owner.leagues.create("Clos", [comingCompetitionSlug], false);
      await friend.leagues.join(league.inviteCode);

      expect(await friend.leagues.closeLeague(league.id)).toBe("not_owner");
      expect(await owner.leagues.closeLeague(league.id)).toBe("closed");
      expect((await friend.leagues.listMine())[0]!.closedAt).toBeDefined();

      expect(await friend.leagues.reopenLeague(league.id)).toBe("not_owner");
      expect(await owner.leagues.reopenLeague(league.id)).toBe("reopened");
      expect((await owner.leagues.listMine())[0]!.closedAt).toBeUndefined();
    });

    it("deletes the league when its owner leaves alone", async () => {
      const { newPlayer, competitionSlug } = await setup();
      const owner = await newPlayer();
      const league = await owner.leagues.create("Solo", [competitionSlug], false);

      expect(await owner.leagues.leave(league.id)).toBe("left");

      expect(await owner.leagues.listMine()).toEqual([]);
    });
  });
}
