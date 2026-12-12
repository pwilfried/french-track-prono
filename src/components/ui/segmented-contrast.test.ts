import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");

/** The first (light theme or shared) value of a token of globals.css, as `#RRGGBB`. */
function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`).exec(css);
  if (!match) throw new Error(`missing token --${name}`);
  return match[1];
}

describe("the game-style view tabs and filter chips (#1473)", () => {
  it("keep every label AA on its track in the light theme", () => {
    expect(contrastRatio(token("brand-ink"), token("brand-soft"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("game-ink"), token("game-night"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keep every label AA on its track at night", () => {
    expect(contrastRatio(token("game-ink-soft"), token("game-card"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("game-night"), token("game-ink"))).toBeGreaterThanOrEqual(4.5);
  });

  it("write the count in white on red and the active chip in night on gold", () => {
    expect(contrastRatio("#FFFFFF", token("game-action"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("game-night"), token("game-gold"))).toBeGreaterThanOrEqual(4.5);
  });
});
