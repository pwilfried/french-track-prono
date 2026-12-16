import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { messages } from "@/app/messages.fr";

// Pictographs, dingbats, arrows, flags and the emoji variation selector (decision of 12 Dec 2026).
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
const SEPARATORS = / · |→/;
const HARD_COLOUR = /#[0-9a-fA-F]{6}\b/;
const OLD_LOOK = /font-display|font-mono|text-xs font-bold uppercase/; // the invite code field keeps its spaced capitals

const ROOT = join(__dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry) && !/\.(stories|test)\./.test(entry) ? [path] : [];
  });
}

const files = [...sources(join(ROOT, "app", "manager")), ...sources(__dirname)];
// The league result page and the card of a scored prediction draw line icons only (#1753).
const resultFiles = [
  join(ROOT, "app", "ligues", "[id]", "epreuves", "[slug]", "page.tsx"),
  join(ROOT, "components", "reveal", "scored-prediction-card.tsx"),
];

const texts = Object.entries(messages)
  .filter(([key]) => /^manager/.test(key))
  .map(([, value]) =>
    JSON.stringify(value, (_, v) => (typeof v === "function" ? v(1, 5, 3, 2) : v)),
  )
  .join("\n");

describe("the Manager screens on the game direction", () => {
  it.each(files.map((file) => [file.slice(ROOT.length + 1), file]))(
    "draws %s without emoji, separator dot, arrow, hard-coded colour or old look",
    (_, file) => {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(SEPARATORS);
      expect(source).not.toMatch(HARD_COLOUR);
      expect(source).not.toMatch(OLD_LOOK);
      expect(source).not.toMatch(EMOJI);
    },
  );

  it("writes its texts without emoji, separator dot or arrow", () => {
    expect(texts).not.toMatch(EMOJI);
    expect(texts).not.toMatch(SEPARATORS);
  });
});

describe("the league result page", () => {
  it.each(resultFiles.map((file) => [file.slice(ROOT.length + 1), file]))(
    "draws %s without emoji",
    (_, file) => {
      expect(readFileSync(file, "utf8")).not.toMatch(EMOJI);
    },
  );

  it("writes the legend and the result texts without emoji", () => {
    const written = JSON.stringify([messages.breakdown, messages.leagueResult], (_, v) =>
      typeof v === "function" ? v(1, 5, 3, 2) : v,
    );
    expect(written).not.toMatch(EMOJI);
  });
});
