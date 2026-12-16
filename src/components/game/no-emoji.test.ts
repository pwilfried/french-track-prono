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

  it("write their texts without any emoji", () => {
    expect(
      JSON.stringify(messages.game, (_, v) => (typeof v === "function" ? v(1, 5) : v)),
    ).not.toMatch(EMOJI);
  });
});
