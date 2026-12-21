import { describe, expect, it } from "vitest";

import {
  listPodcastProposals,
  proposePodcastEpisodes,
  publishProposedEpisode,
  setPodcastFeedUrl,
  settleProposedEpisode,
} from "@/application/podcast-episodes";
import type { PodcastEpisode } from "@/domain/podcast";

import {
  createInMemoryCommunityStore,
  createInMemoryPodcastFeed,
  createInMemoryPodcastProposalStore,
} from "./index";

const FEED = "https://feeds.example.test/frenchtrack.xml";
const episode = (n: number): PodcastEpisode => ({
  guid: `ep-${n}`,
  title: `Épisode ${n}`,
  subtitle: "Un entretien",
  link: `https://www.example.test/ep${n}`,
  publishedAt: `2026-12-${10 + n}T10:00:00.000Z`,
});

function world() {
  const store = createInMemoryPodcastProposalStore({ admins: ["adm"] });
  const feed = createInMemoryPodcastFeed({ [FEED]: [episode(1), episode(2)] });
  const community = createInMemoryCommunityStore();
  return {
    store,
    feed,
    community,
    admin: store.session("adm"),
    cron: () => proposePodcastEpisodes({ feed, proposals: store.server() }).execute(),
  };
}

describe("podcast episodes proposed as announcements", () => {
  it("does nothing without a feed address", async () => {
    const w = world();
    expect(await w.cron()).toEqual({ configured: false, found: 0, added: 0 });
    expect(w.feed.requested).toEqual([]);
  });

  it("proposes the new episodes of the feed, newest first, and never twice", async () => {
    const w = world();
    await setPodcastFeedUrl({ proposals: w.admin }).execute({ url: FEED });
    expect(await w.cron()).toEqual({ configured: true, found: 2, added: 2 });
    expect(await w.cron()).toEqual({ configured: true, found: 2, added: 0 });
    const { pending } = await listPodcastProposals({ proposals: w.admin }).execute();
    expect(pending.map((e) => e.title)).toEqual(["Épisode 2", "Épisode 1"]);
  });

  it("does not bring back an episode the admin dismissed", async () => {
    const w = world();
    await setPodcastFeedUrl({ proposals: w.admin }).execute({ url: FEED });
    await w.cron();
    const [first] = await w.admin.pending();
    await settleProposedEpisode({ proposals: w.admin }).execute({
      id: first.id,
      outcome: "dismissed",
    });
    expect((await w.cron()).added).toBe(0);
    expect(await w.admin.pending()).toHaveLength(1);
  });

  it("publishes an episode as an announcement of kind episode, with its listening link", async () => {
    const w = world();
    await setPodcastFeedUrl({ proposals: w.admin }).execute({ url: FEED });
    await w.cron();
    const [first] = await w.admin.pending();
    const community = w.community.as("adm", { admin: true });
    await publishProposedEpisode({ community, proposals: w.admin }).execute({
      id: first.id,
      notify: true,
    });
    expect(await community.announcements()).toMatchObject([
      { kind: "episode", title: "Épisode 2", link: "https://www.example.test/ep2" },
    ]);
    expect(w.community.notified()).toHaveLength(1);
    await expect(
      publishProposedEpisode({ community, proposals: w.admin }).execute({ id: first.id }),
    ).rejects.toMatchObject({ code: "PODCAST_PROPOSAL_NOT_FOUND" });
  });

  it("refuses a feed address that is not https, and clears it when empty", async () => {
    const w = world();
    await expect(
      setPodcastFeedUrl({ proposals: w.admin }).execute({ url: "http://feeds.example.test/a" }),
    ).rejects.toMatchObject({ code: "PODCAST_FEED_URL_INVALID" });
    await setPodcastFeedUrl({ proposals: w.admin }).execute({ url: FEED });
    await setPodcastFeedUrl({ proposals: w.admin }).execute({ url: " " });
    expect(await w.admin.feedUrl()).toBeNull();
  });

  it("lets a player read nothing and change nothing", async () => {
    const w = world();
    const player = w.store.session("ana");
    await expect(player.pending()).rejects.toMatchObject({ code: "NOT_ADMIN" });
    await expect(
      setPodcastFeedUrl({ proposals: player }).execute({ url: FEED }),
    ).rejects.toMatchObject({
      code: "NOT_ADMIN",
    });
  });

  it("reports an unreadable feed", async () => {
    const w = world();
    await setPodcastFeedUrl({ proposals: w.admin }).execute({
      url: "https://other.example.test/x",
    });
    await expect(w.cron()).rejects.toMatchObject({ code: "PODCAST_FEED_UNAVAILABLE" });
  });
});
