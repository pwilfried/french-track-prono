import { describe, expect, it } from "vitest";

import type { MomentResponse } from "@/domain/moment-reactions";

import { UseCaseError } from "./errors";
import {
  getMomentReactions,
  reactToMoment,
  reportMomentReaction,
  sendPresetMessage,
  type MomentReactionRepository,
} from "./moment-reactions";

type Item = MomentResponse & { userId: string; reportedBy: Set<string> };

/**
 * A small store: Ana and Bob in « Les amis », one moment about Ana; each player sees it through
 * `as(id)`. The full rules are checked against the database in the port's contract.
 */
function world() {
  const items: Item[] = [];
  const members = ["ana", "bob"];
  const pseudos: Record<string, string> = { ana: "Ana", bob: "Bob", cid: "Cid" };
  const key = "perfect_podium:e1:ana";
  const repository = (me: string): MomentReactionRepository => {
    const ok = (leagueId: string, momentKey: string) =>
      leagueId === "friends" && momentKey === key && members.includes(me);
    const visible = (id: string) => items.find((i) => i.id === id);
    const add = (kind: Item["kind"], code: string) =>
      items.push({
        id: `r${items.length + 1}`,
        momentKey: key,
        kind,
        code,
        pseudo: pseudos[me],
        mine: false,
        reported: false,
        userId: me,
        reportedBy: new Set(),
      });
    const drop = (test: (i: Item) => boolean) => {
      const at = items.findIndex((i) => test(i) && i.userId === me);
      if (at >= 0) items.splice(at, 1);
    };
    return {
      list: async (leagueId) =>
        members.includes(me) && leagueId === "friends"
          ? items.map((i) => ({ ...i, mine: i.userId === me, reported: i.reportedBy.has(me) }))
          : [],
      addReaction: async (leagueId, momentKey, reaction) => {
        if (!ok(leagueId, momentKey)) return "refused";
        drop((i) => i.kind === "emoji" && i.code === reaction);
        add("emoji", reaction);
        return "done";
      },
      removeReaction: async (leagueId, momentKey, reaction) => {
        if (!ok(leagueId, momentKey)) return "refused";
        drop((i) => i.kind === "emoji" && i.code === reaction);
        return "done";
      },
      sendMessage: async (leagueId, momentKey, message) => {
        if (!ok(leagueId, momentKey)) return "refused";
        drop((i) => i.kind === "message");
        add("message", message);
        return "done";
      },
      report: async (id) => {
        const item = visible(id);
        if (!item) return "unknown";
        item.reportedBy.add(me);
        return "done";
      },
    };
  };
  const moment = { leagueId: "friends", momentKey: key };
  const as = (id: string) => ({ reactions: repository(id) });
  return { moment, as };
}

const shown = async (ports: ReturnType<ReturnType<typeof world>["as"]>) =>
  (await getMomentReactions(ports).execute({ leagueId: "friends" }))["perfect_podium:e1:ana"];

describe("reacting to a league moment", () => {
  it("adds a reaction then removes it, the counter following", async () => {
    // Given Bob in Ana's league
    const { moment, as } = world();
    // When he reacts with « Record »
    await reactToMoment(as("bob")).execute({ ...moment, reaction: "record", on: true });
    // Then the moment shows one « Record », his
    const record = async (who: "ana" | "bob") =>
      (await shown(as(who)))?.counts.find((c) => c.code === "record");
    expect(await record("ana")).toEqual({ code: "record", count: 1, mine: false });
    expect(await record("bob")).toEqual({ code: "record", count: 1, mine: true });
    // When he taps it again
    await reactToMoment(as("bob")).execute({ ...moment, reaction: "record", on: false });
    // Then it is gone
    expect((await record("ana"))?.count ?? 0).toBe(0);
  });

  it("keeps one reaction of each sort per player", async () => {
    const { moment, as } = world();
    await reactToMoment(as("bob")).execute({ ...moment, reaction: "record", on: true });
    await reactToMoment(as("bob")).execute({ ...moment, reaction: "record", on: true });
    await reactToMoment(as("bob")).execute({ ...moment, reaction: "clap", on: true });
    const counts = (await shown(as("ana")))!.counts;
    expect(counts.map((c) => c.count)).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it("replaces a first preset message with the second on the same moment", async () => {
    const { moment, as } = world();
    await sendPresetMessage(as("bob")).execute({ ...moment, message: "well_played" });
    await sendPresetMessage(as("bob")).execute({ ...moment, message: "rematch" });
    const messages = (await shown(as("ana")))!.messages;
    expect(messages.map((m) => [m.pseudo, m.code])).toEqual([["Bob", "rematch"]]);
  });

  it("refuses a reaction or a message out of the lists, an emoji of before #1728 too", async () => {
    const { moment, as } = world();
    await expect(
      reactToMoment(as("bob")).execute({ ...moment, reaction: "fire", on: true }),
    ).rejects.toEqual(new UseCaseError("INVALID_REACTION"));
    await expect(
      sendPresetMessage(as("bob")).execute({ ...moment, message: "Salut !" }),
    ).rejects.toEqual(new UseCaseError("INVALID_REACTION"));
  });

  it("refuses a player outside the league", async () => {
    const { moment, as } = world();
    await expect(
      reactToMoment(as("cid")).execute({ ...moment, reaction: "record", on: true }),
    ).rejects.toEqual(new UseCaseError("MOMENT_REACTION_REFUSED"));
    await expect(
      sendPresetMessage(as("cid")).execute({ ...moment, message: "well_played" }),
    ).rejects.toEqual(new UseCaseError("MOMENT_REACTION_REFUSED"));
    expect(await getMomentReactions(as("cid")).execute({ leagueId: "friends" })).toEqual({});
  });
});

describe("reporting a reaction of the feed", () => {
  it("shows a message as reported to the player who reported it only", async () => {
    // Given Bob's message under Ana's moment
    const { moment, as } = world();
    await sendPresetMessage(as("bob")).execute({ ...moment, message: "rematch" });
    const id = (await shown(as("ana")))!.messages[0].id;
    // When Ana reports it, twice
    await reportMomentReaction(as("ana")).execute({ reactionId: id });
    await reportMomentReaction(as("ana")).execute({ reactionId: id });
    // Then she sees it reported, and Bob learns nothing
    expect((await shown(as("ana")))!.messages[0].reported).toBe(true);
    expect((await shown(as("bob")))!.messages[0].reported).toBe(false);
  });

  it("refuses to report a reaction that is not there", async () => {
    const { as } = world();
    await expect(reportMomentReaction(as("ana")).execute({ reactionId: "nope" })).rejects.toEqual(
      new UseCaseError("REACTION_UNKNOWN"),
    );
  });

  it("refuses a report beyond 20 in a day with REPORT_LIMIT", async () => {
    const { as } = world();
    const ports = {
      reactions: { ...as("ana").reactions, report: async () => "too_many" as const },
    };
    await expect(reportMomentReaction(ports).execute({ reactionId: "any" })).rejects.toEqual(
      new UseCaseError("REPORT_LIMIT"),
    );
  });
});
