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

// The jokers have their own issue of the milestone: their texts keep their pictographs until then.
const texts = Object.entries(messages)
  .filter(([key]) => /^manager/.test(key) && key !== "managerJokers")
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
      if (!file.endsWith("manager-jokers.tsx") && !file.endsWith("express-transfer.tsx")) {
        expect(source).not.toMatch(EMOJI);
      }
    },
  );

  it("writes its texts without emoji, separator dot or arrow", () => {
    expect(texts).not.toMatch(EMOJI);
    expect(texts).not.toMatch(SEPARATORS);
  });
});
