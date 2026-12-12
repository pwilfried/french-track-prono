import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Pictographs, dingbats, flags, variation selector, arrows and the chevron/triangle glyphs, plus
// the middle dot (decision of 12 Dec 2026, #1487): icons are SVG, separators are commas.
const GLYPHS =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}\u{25B2}-\u{25BF}\u{2039}\u{203A}\u{00B7}\u{2605}]/u;

const root = join(__dirname, "../..");
const dirs = ["components/leaderboard", "components/profile", "app/classement", "app/profil"];

function sources(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(stories|test)\./.test(entry.name) ? [path] : [];
  });
}

// Comments may quote a glyph; only the code and the texts are checked.
const code = (file: string) =>
  readFileSync(join(root, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

describe("the ranking and profile screens", () => {
  it.each(dirs.flatMap(sources))("draw %s without emoji, arrows or middle dots", (file) => {
    expect(code(file)).not.toMatch(GLYPHS);
  });

  it.each([
    "leaderboard",
    "ranking",
    "band",
    "badges",
    "trophies",
    "clubRanking",
    "familyRanking",
    "settings",
    "profile",
    "clubNotices",
  ] as const)("write the « %s » texts without emoji, arrows or middle dots", (key) => {
    const file = readFileSync(join(root, "app/messages.fr.ts"), "utf8");
    const start = file.indexOf(`\n  ${key}: {`);
    const end = file.slice(start + 1).search(/\n {2}\w+: \{/);
    const text = file
      .slice(start, start + 1 + end)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(start).toBeGreaterThan(-1);
    expect(text).not.toMatch(GLYPHS);
  });
});
