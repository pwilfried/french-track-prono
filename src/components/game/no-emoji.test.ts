import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { messages } from "@/app/messages.fr";

// Pictographs, dingbats, flags and the emoji variation selector (decision of 12 Dec 2026).
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

describe("the game direction components", () => {
  it.each(readdirSync(__dirname).filter((file) => file.endsWith(".tsx")))(
    "draws %s without any emoji",
    (file) => {
      expect(readFileSync(join(__dirname, file), "utf8")).not.toMatch(EMOJI);
    },
  );

  // The reveal (#1725): only the reactions stay emoji (#1472), in reaction-bar.tsx.
  it.each(
    readdirSync(join(__dirname, "../reveal")).filter(
      (file) =>
        file.endsWith(".tsx") && !file.endsWith(".stories.tsx") && file !== "reaction-bar.tsx",
    ),
  )("draws the reveal component %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, "../reveal", file), "utf8")).not.toMatch(EMOJI);
  });

  // The league page (#1751): only the reactions stay emoji (#1472), in moment-reactions.tsx.
  it.each(
    readdirSync(join(__dirname, "../leagues")).filter(
      (file) =>
        file.endsWith(".tsx") && !file.endsWith(".stories.tsx") && file !== "moment-reactions.tsx",
    ),
  )("draws the league component %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, "../leagues", file), "utf8")).not.toMatch(EMOJI);
  });

  // Ma communauté (#1727): no emoji in the cards, the pictos are drawn.
  it.each(
    readdirSync(join(__dirname, "../community")).filter(
      (file) => file.endsWith(".tsx") && !file.endsWith(".stories.tsx"),
    ),
  )("draws the community component %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, "../community", file), "utf8")).not.toMatch(EMOJI);
  });

  it("write the texts of the community page without any emoji", () => {
    const source = (_: string, v: unknown) => (typeof v === "function" ? String(v) : v);
    expect(JSON.stringify(messages.community.feed, source)).not.toMatch(EMOJI);
    expect(JSON.stringify(messages.community.announcement, source)).not.toMatch(EMOJI);
  });

  it("write the texts of the leagues without any emoji, except the reactions", () => {
    // A function is read by its source: its arguments are unknown.
    const source = (_: string, v: unknown) => (typeof v === "function" ? String(v) : v);
    // The reactions (#1472) keep their emoji: the four buttons of a moment.
    const feed: Record<string, unknown> = { ...messages.leagues.feed };
    delete feed.reactions;
    expect(JSON.stringify({ ...messages.leagues, feed }, source)).not.toMatch(EMOJI);
    expect(JSON.stringify(messages.leagueResult, source)).not.toMatch(EMOJI);
  });

  it("write their texts without any emoji", () => {
    expect(
      JSON.stringify(messages.game, (_, v) => (typeof v === "function" ? v(1, 5) : v)),
    ).not.toMatch(EMOJI);
  });
});
