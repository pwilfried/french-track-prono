import { describe, expect, it } from "vitest";

import { remainingToday } from "@/domain/suggestion";

import { UseCaseError } from "./errors";
import {
  getMySuggestions,
  getSuggestionInbox,
  reviewSuggestion,
  sendSuggestion,
  type InboxSuggestion,
  type SuggestionRepository,
} from "./suggestions";

const NOW = new Date("2026-12-06T10:00:00Z");

/** One store; each player sees it through their own session, as with row level security. */
function world() {
  const rows: (InboxSuggestion & { userId: string })[] = [];
  const pseudos: Record<string, string> = { jade: "Jade", kim: "Kim", admin: "Admin" };
  const asPlayer = (me: string): SuggestionRepository => ({
    async send(userId, s) {
      const mine = rows.filter((r) => r.userId === userId).map((r) => r.createdAt);
      if (remainingToday(mine, NOW) === 0) throw new UseCaseError("SUGGESTION_LIMIT");
      rows.unshift({
        ...s,
        id: `s${rows.length + 1}`,
        userId,
        pseudo: pseudos[userId] ?? null,
        status: "received",
        reply: null,
        createdAt: NOW,
      });
    },
    async listMine(userId) {
      return rows.filter((r) => r.userId === userId && r.userId === me);
    },
    async listAll() {
      if (me !== "admin") return "not_admin";
      return rows;
    },
    async setStatus(id, status, reply) {
      if (me !== "admin") return "not_admin";
      const row = rows.find((r) => r.id === id);
      if (!row) throw new UseCaseError("SUGGESTION_UNKNOWN");
      Object.assign(row, { status, reply });
    },
  });
  return { asPlayer };
}

const send = (repo: SuggestionRepository, userId: string, text: string) =>
  sendSuggestion({ suggestions: repo }).execute({ userId, kind: "idea", text, page: "/accueil" });

describe("sending a suggestion", () => {
  it("lists the suggestion sent in « Mes suggestions », received, with one less to send today", async () => {
    // given
    const { asPlayer } = world();
    const jade = asPlayer("jade");
    // when
    await send(jade, "jade", "  Un mode sombre pour le Manager  ");
    // then
    const mine = await getMySuggestions({ suggestions: jade }).execute({
      userId: "jade",
      now: NOW,
    });
    expect(mine.suggestions).toMatchObject([
      {
        kind: "idea",
        text: "Un mode sombre pour le Manager",
        page: "/accueil",
        status: "received",
      },
    ]);
    expect(mine.remainingToday).toBe(4);
  });

  it("refuses a text that is too short, and sends nothing", async () => {
    const { asPlayer } = world();
    const jade = asPlayer("jade");
    await expect(send(jade, "jade", "Court")).rejects.toEqual(
      new UseCaseError("SUGGESTION_INVALID"),
    );
    const mine = await getMySuggestions({ suggestions: jade }).execute({
      userId: "jade",
      now: NOW,
    });
    expect(mine.suggestions).toEqual([]);
  });

  it("refuses the sixth suggestion of the day", async () => {
    const { asPlayer } = world();
    const jade = asPlayer("jade");
    for (let i = 1; i <= 5; i += 1) await send(jade, "jade", `Suggestion numéro ${i}`);
    await expect(send(jade, "jade", "Suggestion numéro 6")).rejects.toEqual(
      new UseCaseError("SUGGESTION_LIMIT"),
    );
    const mine = await getMySuggestions({ suggestions: jade }).execute({
      userId: "jade",
      now: NOW,
    });
    expect(mine.remainingToday).toBe(0);
  });

  it("shows a player none of the suggestions of the others", async () => {
    const { asPlayer } = world();
    await send(asPlayer("jade"), "jade", "Une idée de Jade pour l'app");
    const mine = await getMySuggestions({ suggestions: asPlayer("kim") }).execute({
      userId: "kim",
      now: NOW,
    });
    expect(mine.suggestions).toEqual([]);
  });
});

describe("the suggestions inbox", () => {
  it("lists every suggestion for an admin, filtered by kind and status, with the count to do", async () => {
    // given
    const { asPlayer } = world();
    await send(asPlayer("jade"), "jade", "Une idée de Jade pour l'app");
    await sendSuggestion({ suggestions: asPlayer("kim") }).execute({
      userId: "kim",
      kind: "bug",
      text: "Le bouton Envoyer ne répond pas",
      page: "",
    });
    const admin = asPlayer("admin");
    // when
    const all = await getSuggestionInbox({ suggestions: admin }).execute({});
    const bugs = await getSuggestionInbox({ suggestions: admin }).execute({ kind: "bug" });
    const done = await getSuggestionInbox({ suggestions: admin }).execute({ status: "done" });
    // then
    if (all === "not_admin" || bugs === "not_admin" || done === "not_admin") throw new Error();
    expect(all.suggestions.map((s) => s.pseudo)).toEqual(["Kim", "Jade"]);
    expect(all.todo).toBe(2);
    expect(bugs.suggestions.map((s) => s.pseudo)).toEqual(["Kim"]);
    expect(bugs.counts.received).toBe(1);
    expect(done.suggestions).toEqual([]);
  });

  it("is closed to a player", async () => {
    const { asPlayer } = world();
    expect(await getSuggestionInbox({ suggestions: asPlayer("jade") }).execute({})).toBe(
      "not_admin",
    );
  });

  it("lets an admin mark a suggestion done with a reply the author reads", async () => {
    // given
    const { asPlayer } = world();
    const jade = asPlayer("jade");
    await send(jade, "jade", "Une idée de Jade pour l'app");
    const [{ id }] = (
      await getMySuggestions({ suggestions: jade }).execute({
        userId: "jade",
        now: NOW,
      })
    ).suggestions;
    // when
    await reviewSuggestion({ suggestions: asPlayer("admin") }).execute({
      id,
      status: "done",
      reply: "  C'est en ligne !  ",
    });
    // then
    const mine = await getMySuggestions({ suggestions: jade }).execute({
      userId: "jade",
      now: NOW,
    });
    expect(mine.suggestions[0]).toMatchObject({ status: "done", reply: "C'est en ligne !" });
  });

  it("refuses an unknown status or a reply over 280 characters", async () => {
    const { asPlayer } = world();
    const review = reviewSuggestion({ suggestions: asPlayer("admin") });
    await expect(review.execute({ id: "x", status: "maybe", reply: "" })).rejects.toEqual(
      new UseCaseError("SUGGESTION_INVALID"),
    );
    await expect(
      review.execute({ id: "x", status: "done", reply: "r".repeat(281) }),
    ).rejects.toEqual(new UseCaseError("SUGGESTION_INVALID"));
  });

  it("says when the suggestion no longer exists, and refuses a player", async () => {
    const { asPlayer } = world();
    await expect(
      reviewSuggestion({ suggestions: asPlayer("admin") }).execute({
        id: "gone",
        status: "done",
        reply: "",
      }),
    ).rejects.toEqual(new UseCaseError("SUGGESTION_UNKNOWN"));
    expect(
      await reviewSuggestion({ suggestions: asPlayer("jade") }).execute({
        id: "gone",
        status: "done",
        reply: "",
      }),
    ).toBe("not_admin");
  });
});
