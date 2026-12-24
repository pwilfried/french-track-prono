import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  checkAnnouncement,
  checkSchedule,
  linkDomain,
  openRate,
  publishInstant,
  removeInstant,
  checkPoll,
  communityMoments,
  leagueNews,
  type CommunityMoment,
  homeCommunityCard,
  latestEpisode,
  pollPhase,
  type Announcement,
  pollResults,
  type Poll,
} from "./community";
import type { FeedMoment } from "./league-moments";

const NOW = new Date("2026-11-15T12:00:00.000Z");

const moment = (key: string, happenedAt: string): FeedMoment => ({
  key,
  kind: "perfect_podium",
  happenedAt,
  pseudo: key,
});

describe("communityMoments", () => {
  it("merges the moments of several leagues, latest first, each with its league", () => {
    const merged = communityMoments(
      [
        {
          league: { id: "a", name: "Amis" },
          moments: [moment("a1", "2026-11-14T19:00:00Z"), moment("a2", "2026-11-12T19:00:00Z")],
        },
        { league: { id: "b", name: "Bureau" }, moments: [moment("b1", "2026-11-13T19:00:00Z")] },
      ],
      10,
    );
    expect(merged.map((m) => [m.key, m.leagueName])).toEqual([
      ["a1", "Amis"],
      ["b1", "Bureau"],
      ["a2", "Amis"],
    ]);
  });

  it("keeps only the latest moments up to the limit", () => {
    const merged = communityMoments(
      [
        { league: { id: "a", name: "A" }, moments: [moment("old", "2026-11-01T19:00:00Z")] },
        { league: { id: "b", name: "B" }, moments: [moment("new", "2026-11-14T19:00:00Z")] },
      ],
      1,
    );
    expect(merged.map((m) => m.key)).toEqual(["new"]);
  });

  it("does not depend on the order of the leagues", () => {
    const feeds = [
      { league: { id: "a", name: "A" }, moments: [moment("x", "2026-11-14T19:00:00Z")] },
      { league: { id: "b", name: "B" }, moments: [moment("x", "2026-11-14T19:00:00Z")] },
    ];
    expect(communityMoments(feeds, 10)).toEqual(communityMoments([...feeds].reverse(), 10));
  });
});

const announcement = (
  id: string,
  kind: Announcement["kind"],
  publishedAt: string,
): Announcement => ({
  id,
  kind,
  title: id,
  subtitle: null,
  link: "https://example.test/" + id,
  publishedAt,
});

describe("latestEpisode", () => {
  it("picks the latest episode, whatever the order and the other announcements", () => {
    const old = announcement("old", "episode", "2026-11-10T08:00:00.000Z");
    const recent = announcement("recent", "episode", "2026-11-14T08:00:00.000Z");
    const newer = announcement("newer", "schedule", "2026-11-15T08:00:00.000Z");
    expect(latestEpisode([old, newer, recent])).toBe(recent);
    expect(latestEpisode([recent, old])).toBe(recent);
  });

  it("is null without an episode", () => {
    expect(latestEpisode([])).toBeNull();
    expect(latestEpisode([announcement("a", "schedule", "2026-11-15T08:00:00.000Z")])).toBeNull();
  });
});

describe("checkAnnouncement", () => {
  it("accepts a new episode with where to listen to it, trimmed", () => {
    expect(
      checkAnnouncement({
        kind: "episode",
        title: "  Épisode 42 ",
        subtitle: "",
        link: "https://example.test/42",
      }),
    ).toEqual({
      kind: "episode",
      title: "Épisode 42",
      subtitle: null,
      link: "https://example.test/42",
    });
  });

  it.each([
    ["an episode without a link", { kind: "episode", title: "Épisode", subtitle: "", link: "" }],
    ["an empty title", { kind: "schedule", title: " ", subtitle: "", link: "" }],
    ["a title too long", { kind: "schedule", title: "x".repeat(61), subtitle: "", link: "" }],
    [
      "a subtitle too long",
      { kind: "schedule", title: "Programme", subtitle: "x".repeat(121), link: "" },
    ],
    ["an unknown kind", { kind: "chat", title: "Salut", subtitle: "", link: "" }],
    [
      "a link that is not https",
      { kind: "schedule", title: "Programme", subtitle: "", link: "http://x.test" },
    ],
  ])("refuses %s", (_, input) => {
    expect(checkAnnouncement(input)).toBe("ANNOUNCEMENT_INVALID");
  });

  it("accepts a page of the app as link", () => {
    expect(
      checkAnnouncement({
        kind: "competition_open",
        title: "Paris",
        subtitle: "",
        link: "/competitions/paris",
      }),
    ).toMatchObject({ link: "/competitions/paris" });
  });
});

describe("checkPoll", () => {
  const later = "2026-11-16T12:00:00.000Z";

  it("keeps the answers given, trimmed, and leaves out the empty ones", () => {
    expect(
      checkPoll(
        { question: " Qui gagne ? ", options: ["Alpha ", "", "Bravo", ""], closesAt: later },
        NOW,
      ),
    ).toEqual({ question: "Qui gagne ?", options: ["Alpha", "Bravo"], closesAt: later });
  });

  it.each([
    ["one answer", { question: "Qui ?", options: ["A"], closesAt: later }],
    ["five answers", { question: "Qui ?", options: ["A", "B", "C", "D", "E"], closesAt: later }],
    ["the same answer twice", { question: "Qui ?", options: ["A", "a"], closesAt: later }],
    ["an answer too long", { question: "Qui ?", options: ["A", "x".repeat(41)], closesAt: later }],
    ["an empty question", { question: "", options: ["A", "B"], closesAt: later }],
    [
      "a closing date already past",
      { question: "Qui ?", options: ["A", "B"], closesAt: "2026-11-15T11:00:00.000Z" },
    ],
    [
      "a closing date that is not a date",
      { question: "Qui ?", options: ["A", "B"], closesAt: "demain" },
    ],
  ])("refuses %s", (_, input) => {
    expect(checkPoll(input, NOW)).toBe("POLL_INVALID");
  });
});

const poll = (over: Partial<Poll> = {}): Poll => ({
  id: "p",
  question: "Qui gagne ?",
  options: ["Alpha", "Bravo"],
  closesAt: "2026-11-16T12:00:00.000Z",
  myChoice: null,
  votes: null,
  ...over,
});

describe("pollPhase", () => {
  it("is open until the player votes, then voted, then closed at its date", () => {
    expect(pollPhase(poll(), NOW)).toBe("open");
    expect(pollPhase(poll({ myChoice: 0, votes: [1, 0] }), NOW)).toBe("voted");
    expect(pollPhase(poll({ closesAt: "2026-11-15T12:00:00.000Z" }), NOW)).toBe("closed");
  });
});

describe("pollResults", () => {
  it("gives each answer its votes and its share, the total making 100", () => {
    expect(pollResults([1, 1, 1])).toEqual({
      total: 3,
      answers: [
        { votes: 1, percent: 34 },
        { votes: 1, percent: 33 },
        { votes: 1, percent: 33 },
      ],
    });
  });

  it("gives 0 % to every answer when nobody voted", () => {
    expect(pollResults([0, 0])).toEqual({
      total: 0,
      answers: [
        { votes: 0, percent: 0 },
        { votes: 0, percent: 0 },
      ],
    });
  });

  it("always shares 100 % between the answers once someone voted", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(1000), { minLength: 2, maxLength: 4 }), (votes) => {
        const { total, answers } = pollResults(votes);
        const sum = answers.reduce((s, a) => s + a.percent, 0);
        expect(sum).toBe(total === 0 ? 0 : 100);
        expect(answers.every((a) => a.percent >= 0 && a.percent <= 100)).toBe(true);
      }),
    );
  });
});

describe("homeCommunityCard", () => {
  const announcement = (
    id: string,
    kind: Announcement["kind"],
    publishedAt: string,
  ): Announcement => ({ id, kind, title: id, subtitle: null, link: null, publishedAt });
  const poll = (id: string, over: Partial<Poll> = {}): Poll => ({
    id,
    question: id,
    options: ["a", "b"],
    closesAt: "2026-11-20T12:00:00.000Z",
    myChoice: null,
    votes: null,
    ...over,
  });
  const seasonEnd = (key: string, happenedAt: string) => ({
    ...moment(key, happenedAt),
    kind: "trophy" as const,
    trophy: { kind: "league" as const, podium: [{ pseudo: key, metal: "gold" as const }] },
    leagueId: "l",
    leagueName: "Amis",
  });
  const episode = announcement("ep", "episode", "2026-11-14T08:00:00.000Z");
  const news = announcement("news", "schedule", "2026-11-14T09:00:00.000Z");
  const all = {
    polls: [poll("voted", { myChoice: 0, votes: [1, 0] }), poll("open")],
    announcements: [news, episode],
    moments: [seasonEnd("end", "2026-11-14T10:00:00.000Z")],
  };

  it("puts first a poll the player can still vote in", () => {
    expect(homeCommunityCard(all, NOW)).toEqual({ kind: "poll", poll: all.polls[1] });
  });

  it("then the latest podcast episode", () => {
    expect(
      homeCommunityCard(
        { ...all, polls: [poll("closed", { closesAt: "2026-11-01T00:00:00Z" })] },
        NOW,
      ),
    ).toEqual({
      kind: "episode",
      announcement: episode,
    });
  });

  it("then the latest announcement", () => {
    const older = announcement("old", "competition_open", "2026-11-01T09:00:00.000Z");
    expect(homeCommunityCard({ ...all, polls: [], announcements: [older, news] }, NOW)).toEqual({
      kind: "announcement",
      announcement: news,
    });
  });

  it("then the latest end of season of one of the player's leagues", () => {
    const later = seasonEnd("later", "2026-11-14T11:00:00.000Z");
    const other = {
      ...moment("podium", "2026-11-14T12:00:00.000Z"),
      leagueId: "l",
      leagueName: "Amis",
    };
    expect(
      homeCommunityCard(
        { polls: [], announcements: [], moments: [other, all.moments[0]!, later] },
        NOW,
      ),
    ).toEqual({ kind: "season_end", moment: later });
  });

  it("never takes a podium made again for an end of season (#1316)", () => {
    const first = seasonEnd("first", "2026-11-14T11:00:00.000Z");
    const updated = {
      ...seasonEnd("updated", "2026-11-15T11:00:00.000Z"),
      trophy: { kind: "league" as const, updated: true as const },
    };
    expect(
      homeCommunityCard({ polls: [], announcements: [], moments: [first, updated] }, NOW),
    ).toEqual({ kind: "season_end", moment: first });
  });

  it("is null when there is nothing of the kind", () => {
    const other = {
      ...moment("podium", "2026-11-14T12:00:00.000Z"),
      leagueId: "l",
      leagueName: "Amis",
    };
    expect(homeCommunityCard({ polls: [], announcements: [], moments: [other] }, NOW)).toBeNull();
  });
});

describe("announcement links", () => {
  it.each([
    "//evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
    "http://x.test",
    "https://",
    "/a b",
  ])("refuses the link %s", (link) => {
    expect(checkAnnouncement({ kind: "schedule", title: "Programme", subtitle: "", link })).toBe(
      "ANNOUNCEMENT_INVALID",
    );
  });

  it("shows the domain of an https link and none for a page of the app", () => {
    expect(linkDomain("https://podcast.example.test/ep/42")).toBe("podcast.example.test");
    expect(linkDomain("/competitions/abc")).toBeNull();
    expect(linkDomain("//evil.test")).toBeNull();
    expect(linkDomain(null)).toBeNull();
  });
});

describe("announcement schedule", () => {
  const now = new Date("2026-12-21T10:00:00.000Z");

  it("proposes tonight 19:00 and tomorrow 07:00 in Paris time, tonight rolling over once past", () => {
    expect(publishInstant("now", now)).toBeNull();
    expect(publishInstant("tonight", now)).toBe("2026-12-21T18:00:00.000Z");
    expect(publishInstant("tomorrow", now)).toBe("2026-12-22T06:00:00.000Z");
    expect(publishInstant("tonight", new Date("2026-12-21T19:30:00.000Z"))).toBe(
      "2026-12-22T18:00:00.000Z",
    );
  });

  it("removes after 3 or 7 days from the publication, or never by itself", () => {
    expect(removeInstant("days3", "2026-12-21T18:00:00.000Z", now)).toBe(
      "2026-12-24T18:00:00.000Z",
    );
    expect(removeInstant("days7", null, now)).toBe("2026-12-28T10:00:00.000Z");
    expect(removeInstant("manual", null, now)).toBeNull();
  });

  it("refuses a removal before the publication and a date that is not one", () => {
    expect(checkSchedule({ publishAt: "", removeAt: "" }, now)).toEqual({
      publishAt: null,
      removeAt: null,
    });
    expect(
      checkSchedule(
        { publishAt: "2026-12-22T06:00:00.000Z", removeAt: "2026-12-21T12:00:00.000Z" },
        now,
      ),
    ).toBe("ANNOUNCEMENT_INVALID");
    expect(checkSchedule({ publishAt: "nope", removeAt: "" }, now)).toBe("ANNOUNCEMENT_INVALID");
  });

  it("gives the share of viewers who opened it", () => {
    expect(openRate({ views: 0, clicks: 0 })).toBe(0);
    expect(openRate({ views: 1812, clicks: 264 })).toBe(15);
  });
});

describe("leagueNews (#1989)", () => {
  const now = new Date("2026-12-01T10:00:00Z");
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const moment = (key: string, leagueId: string, hoursAgo: number): CommunityMoment => ({
    key,
    kind: "new_leader",
    happenedAt: at(hoursAgo),
    pseudo: "Démo Foulée",
    leagueId,
    leagueName: leagueId === "a" ? "Alpha" : "Bravo",
  });

  it("counts the moments of the last 24 hours per league, busiest first", () => {
    const news = leagueNews(
      [moment("1", "a", 2), moment("2", "b", 3), moment("3", "b", 5), moment("4", "a", 30)],
      now,
    );
    expect(news.map((n) => [n.leagueId, n.count])).toEqual([
      ["b", 2],
      ["a", 1],
    ]);
  });

  it("leaves out a league with nothing in the last 24 hours", () => {
    expect(leagueNews([moment("1", "a", 25)], now)).toEqual([]);
  });

  it("returns nothing for a player without moments", () => {
    expect(leagueNews([], now)).toEqual([]);
  });
});
