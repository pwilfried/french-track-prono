import { describe, expect, it } from "vitest";

import { checkPush, hasEmoji, PUSH_MESSAGE_MAX, PUSH_TITLE_MAX } from "./admin-push";

const ok = {
  title: "Finale ce soir",
  message: "Pronos avant 21 h",
  link: "/communaute",
  target: { kind: "all" as const },
};

describe("checkPush", () => {
  it("trims a valid notification", () => {
    expect(checkPush({ ...ok, title: "  Finale  " })?.title).toBe("Finale");
  });

  it("rejects an empty title or message", () => {
    expect(checkPush({ ...ok, title: "  " })).toBeNull();
    expect(checkPush({ ...ok, message: "" })).toBeNull();
  });

  it("rejects a title or a message over the limit", () => {
    expect(checkPush({ ...ok, title: "a".repeat(PUSH_TITLE_MAX + 1) })).toBeNull();
    expect(checkPush({ ...ok, message: "a".repeat(PUSH_MESSAGE_MAX + 1) })).toBeNull();
    expect(checkPush({ ...ok, title: "a".repeat(PUSH_TITLE_MAX) })).not.toBeNull();
  });

  it("rejects an emoji and a link outside the app", () => {
    expect(hasEmoji("Bravo \u{1F3C6}")).toBe(true);
    expect(checkPush({ ...ok, title: "Bravo \u{1F3C6}" })).toBeNull();
    expect(checkPush({ ...ok, link: "https://example.test" })).toBeNull();
    expect(checkPush({ ...ok, link: "//example.test" })).toBeNull();
  });

  it("rejects a league or competition target without an id", () => {
    expect(checkPush({ ...ok, target: { kind: "league", id: "" } })).toBeNull();
    expect(checkPush({ ...ok, target: { kind: "competition", id: "c1" } })).not.toBeNull();
  });
});

describe("a trapped push link (break check v0.59)", () => {
  it("opens only a listed page of the app", () => {
    for (const link of [
      "javascript:alert(1)",
      "https://evil.test",
      "//evil.test",
      "/\\evil.test",
      "/communaute?next=https://evil.test",
      " /communaute",
    ]) {
      expect(checkPush({ ...ok, link })).toBeNull();
    }
  });
});
