import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(join(__dirname, "globals.css"), "utf8");

/** The value of a `--game-*` token of globals.css, as `#RRGGBB`. */
function token(name: string): string {
  const match = new RegExp(`--game-${name}:\\s*(#[0-9a-fA-F]{6});`).exec(css);
  if (!match) throw new Error(`missing token --game-${name}`);
  return match[1];
}

const BACKGROUNDS = ["night", "card", "nav"] as const;

describe("the colour tokens of the game direction", () => {
  it("defines the colours of docs/DESIGN.md", () => {
    expect(token("night").toUpperCase()).toBe("#052B5C");
    expect(token("card").toUpperCase()).toBe("#0A3A7A");
    expect(token("nav").toUpperCase()).toBe("#041F45");
    expect(token("tartan").toUpperCase()).toBe("#C24A33");
    expect(token("action").toUpperCase()).toBe("#E03020");
    expect(token("gold").toUpperCase()).toBe("#FFC857");
    expect(token("cream").toUpperCase()).toBe("#FDFBF5");
  });

  it.each(["ink", "ink-soft", "ink-muted", "gold", "alert"])(
    "keeps the %s text AA on the night, card and nav backgrounds",
    (ink) => {
      for (const background of BACKGROUNDS) {
        expect(contrastRatio(token(ink), token(background))).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("keeps the section title AA on the secondary sections it is written on", () => {
    expect(contrastRatio(token("section-title"), token("nav"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the green of points won AA on the page and at least 3:1 (large numbers) on a card", () => {
    expect(contrastRatio(token("win"), token("night"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("win"), token("nav"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("win"), token("card"))).toBeGreaterThanOrEqual(3);
  });

  it("writes white on the main action, the joker banner and the tartan", () => {
    expect(contrastRatio("#FFFFFF", token("action"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", token("tartan"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the bib number, the joker card and the leaders' gold bib readable", () => {
    expect(contrastRatio(token("bib-ink"), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("night"), token("cream"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("night"), token("gold"))).toBeGreaterThanOrEqual(4.5);
  });
});
