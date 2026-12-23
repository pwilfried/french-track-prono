import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const DIR = __dirname;
const GAME_INK = /text-game-(ink|ink-soft|ink-muted|win-text|alert-text|gold-text)\b/;

/** The class strings of a source file that put a night background under themed game inks. */
function offenders(source: string): string[] {
  return [...source.matchAll(/"([^"]*\bbg-game-night\b[^"]*)"/g)]
    .map((m) => m[1])
    .filter((classes) => !classes.includes("game-night-tokens") && GAME_INK.test(classes));
}

describe("the night surfaces of the Manager", () => {
  it("keep the light inks on a night background in the light theme", () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith(".tsx") && !f.includes(".stories."));
    const bad = files.filter((f) => offenders(readFileSync(join(DIR, f), "utf8")).length > 0);
    expect(bad).toEqual([]);
  });

  it("gives the first mercato guide and the tutorial the night tokens", () => {
    for (const file of ["first-mercato.tsx", "manager-tutorial.tsx"]) {
      const source = readFileSync(join(DIR, file), "utf8");
      expect(source).toMatch(/game-night-tokens[^"]*bg-game-night/);
    }
  });
});
