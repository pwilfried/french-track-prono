import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ANIMALS } from "@/domain/band";
import { ACCESSORIES, type Outfit } from "@/domain/outfit";

import { PlayerFigure } from "./player-figure";

const OUTFIT: Outfit = {
  animal: "guepard",
  pattern: "diag",
  color: "blue",
  patternColor: "gold",
  number: 127,
  accessory: "none",
};

const draw = (props: Partial<Parameters<typeof PlayerFigure>[0]> = {}) =>
  renderToStaticMarkup(createElement(PlayerFigure, { outfit: OUTFIT, ...props }));

const wearing = (patch: Partial<Outfit>) => ({ outfit: { ...OUTFIT, ...patch } });

describe("PlayerFigure", () => {
  it("frames the bust in portrait, the head in a round disc and the shirt alone", () => {
    expect(draw({ view: "bust", size: 120 })).toContain('width="120" height="150"');
    expect(draw({ view: "head", size: 40 })).toContain('width="40" height="40"');
    expect(draw({ view: "head" })).toContain("rounded-full");
    expect(draw({ view: "shirt" })).not.toContain('data-part="head"');
    expect(draw({ view: "shirt" })).not.toContain('data-part="body"');
  });

  it("writes the number on the bust from 60 px up only", () => {
    expect(draw({ size: 60 })).toContain(">127</text>");
    expect(draw({ size: 59 })).not.toContain(">127</text>");
  });

  it("never writes the number on a round head", () => {
    expect(draw({ view: "head", size: 120 })).not.toContain(">127</text>");
  });

  it("names the figure for a screen reader", () => {
    expect(draw()).toContain('aria-label="Guépard en maillot, dossard 127"');
    expect(draw(wearing({ accessory: "glasses" }))).toContain(
      'aria-label="Guépard en maillot, dossard 127, avec lunettes"',
    );
    expect(draw({ view: "shirt" })).toContain('aria-label="Maillot à écharpe"');
  });

  it("is hidden from screen readers next to the player's name", () => {
    const html = draw({ decorative: true });
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("aria-label");
  });

  it("draws every accessory on every head", () => {
    for (const animal of ANIMALS) {
      for (const accessory of ACCESSORIES) {
        const html = draw(wearing({ animal, accessory }));
        expect(html).not.toMatch(/NaN|undefined/);
        expect(html.includes("data-accessory")).toBe(accessory !== "none");
      }
    }
  });

  it("paints both side panels in the colour of the pattern, and one chest band only", () => {
    const panels = draw(wearing({ pattern: "side" })).match(/width="14"[^>]*var\(--game-gold\)/g);
    expect(panels).toHaveLength(2);
    expect(draw(wearing({ pattern: "band" }))).toContain('height="5" fill="var(--game-bib-blue)"');
  });
});
