import { describe, expect, it } from "vitest";

import type { CommunityRepository } from "@/application/community";
import type { Poll } from "@/domain/community";

/** `admin` acts as an admin; `voter` and `other` as two players. */
export type CommunityWorld = {
  admin: CommunityRepository;
  voter: CommunityRepository;
  other: CommunityRepository;
};

const tomorrow = () => new Date(Date.now() + 86400000).toISOString();

/** Contract of the CommunityRepository port, run against the in-memory fake AND Supabase. */
export function communityContract(name: string, world: () => Promise<CommunityWorld>) {
  describe(`CommunityRepository contract: ${name}`, () => {
    it("publishes an announcement a player reads, until the admin removes it", async () => {
      const w = await world();
      const title = `Épisode ${crypto.randomUUID().slice(0, 8)}`;
      const id = await w.admin.publishAnnouncement(
        {
          kind: "episode",
          title,
          subtitle: "Les finales",
          link: "https://example.test/episode",
        },
        false,
      );
      expect(id).not.toBe("not_admin");
      expect((await w.voter.announcements()).find((a) => a.id === id)).toMatchObject({
        kind: "episode",
        title,
        subtitle: "Les finales",
        link: "https://example.test/episode",
      });

      expect(await w.admin.removeAnnouncement(id as string)).toBe("removed");
      expect((await w.voter.announcements()).some((a) => a.id === id)).toBe(false);
    });

    it("keeps a scheduled announcement from the players, and counts views and clicks", async () => {
      const w = await world();
      const later = new Date(Date.now() + 2 * 86400000).toISOString();
      const scheduled = (await w.admin.publishAnnouncement(
        { kind: "schedule", title: "Plus tard", subtitle: null, link: null },
        false,
        { publishAt: later, removeAt: null },
      )) as string;
      const online = (await w.admin.publishAnnouncement(
        { kind: "schedule", title: "En ligne", subtitle: null, link: "/communaute" },
        false,
      )) as string;
      expect((await w.voter.announcements()).some((a) => a.id === scheduled)).toBe(false);
      expect((await w.voter.announcements()).some((a) => a.id === online)).toBe(true);

      await w.voter.recordAnnouncement(online, "view");
      await w.other.recordAnnouncement(online, "view");
      await w.voter.recordAnnouncement(online, "click");
      await w.voter.recordAnnouncement(scheduled, "view");
      const list = (await w.admin.adminAnnouncements()) as { id: string }[];
      expect(list.find((a) => a.id === online)).toMatchObject({ views: 2, clicks: 1 });
      expect(list.find((a) => a.id === scheduled)).toMatchObject({ views: 0, clicks: 0 });
      await w.admin.removeAnnouncement(online);
      await w.admin.removeAnnouncement(scheduled);
    });

    it("takes one vote per player and shows the results only after it", async () => {
      const w = await world();
      const id = (await w.admin.createPoll(
        {
          question: "Qui gagne ?",
          options: ["Alpha", "Bravo"],
          closesAt: tomorrow(),
        },
        false,
      )) as string;
      const pollOf = async (repository: CommunityRepository) =>
        (await repository.polls()).find((p) => p.id === id);

      expect(await pollOf(w.voter)).toMatchObject({ myChoice: null, votes: null });
      expect(await w.voter.vote(id, 1)).toBe("voted");
      expect(await w.voter.vote(id, 0)).toBe("already_voted");
      expect(await w.other.vote(id, 5)).toBe("invalid");
      expect(await pollOf(w.voter)).toMatchObject({ myChoice: 1, votes: [0, 1] });
      expect(await pollOf(w.other)).toMatchObject({ myChoice: null, votes: null });

      expect(await w.admin.removePoll(id)).toBe("removed");
      expect(await pollOf(w.voter)).toBeUndefined();
      expect(await w.voter.vote(id, 0)).toBe("not_found");
    });

    it("refuses a player who is not an admin", async () => {
      const w = await world();
      expect(
        await w.voter.publishAnnouncement(
          {
            kind: "schedule",
            title: "Programme",
            subtitle: null,
            link: null,
          },
          true,
        ),
      ).toBe("not_admin");
      expect(
        await w.voter.createPoll(
          { question: "Qui ?", options: ["A", "B"], closesAt: tomorrow() },
          true,
        ),
      ).toBe("not_admin");
      expect(await w.voter.adminPolls(10)).toBe("not_admin");
    });

    it("gives the admin the votes of every poll, whoever voted (#1216)", async () => {
      const w = await world();
      const id = (await w.admin.createPoll(
        {
          question: "Qui gagne ?",
          options: ["Alpha", "Bravo", "Charlie"],
          closesAt: tomorrow(),
        },
        false,
      )) as string;
      await w.voter.vote(id, 2);
      await w.other.vote(id, 2);

      const polls = await w.admin.adminPolls(10);
      expect(polls).not.toBe("not_admin");
      expect((polls as Poll[]).find((p) => p.id === id)).toMatchObject({
        question: "Qui gagne ?",
        votes: [0, 0, 2],
      });
      await w.admin.removePoll(id);
    });
  });
}
