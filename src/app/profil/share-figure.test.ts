import { readFileSync } from "node:fs";
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { ANIMALS } from "@/domain/band";
import { BIB_COLORS } from "@/domain/bib";
import { ACCESSORIES, DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import { contrastRatio } from "@/lib/contrast";

import { SHARE_FIGURE, shareFigure } from "./share-figure";

const OUTFIT: Outfit = {
  ...DEFAULT_OUTFIT,
  number: 127,
  pattern: "band",
  color: "night",
  patternColor: "gold",
};

/** Every element of a tree, as satori will walk it: it only knows tags. */
function elements(node: ReactNode): { type: unknown; props: Record<string, unknown> }[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...elements(node.props.children as ReactNode)];
}

describe("shareFigure", () => {
  it("uses tags and fixed colours only, for every animal and accessory", () => {
    for (const animal of ANIMALS) {
      for (const accessory of ACCESSORIES) {
        const all = elements(shareFigure({ ...OUTFIT, animal, accessory }, 360));
        expect(all.every((e) => typeof e.type === "string")).toBe(true);
        const props = JSON.stringify(all.map((e) => ({ ...e.props, children: undefined })));
        expect(props).not.toMatch(/var\(|className|NaN|undefined/);
      }
    }
  });

  it("writes the bib number over the drawing, which cannot hold text", () => {
    const all = elements(shareFigure(OUTFIT, 360));
    expect(all.some((e) => e.type === "text")).toBe(false);
    expect(all.some((e) => e.type === "div" && e.props.children === "127")).toBe(true);
  });

  it("draws the singlet in the colours of the outfit", () => {
    const fills = elements(shareFigure(OUTFIT, 360)).map((e) => e.props.fill);
    expect(fills).toContain(SHARE_FIGURE.paint.colors.night);
    expect(fills).toContain(SHARE_FIGURE.paint.colors.gold);
  });

  // The outline drawn around the athlete and their singlet is what sets them apart from the
  // panel, whatever the fur or the colour: white or gold alone would not.
  it("outlines the athlete with an AA non-text contrast on the panel", () => {
    expect(contrastRatio(SHARE_FIGURE.outline, SHARE_FIGURE.backdrop)).toBeGreaterThanOrEqual(3);
    const strokes = elements(shareFigure(OUTFIT, 360)).map((e) => e.props.stroke);
    expect(strokes).toContain(SHARE_FIGURE.outline);
  });

  it("paints each colour as the app does", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const token = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))![1];
    const names = {
      blue: "game-bib-blue",
      red: "game-action",
      gold: "game-gold",
      green: "game-win",
      night: "game-night",
    } as const;
    for (const color of BIB_COLORS) {
      const expected = color === "white" ? "#ffffff" : token(names[color]);
      expect(SHARE_FIGURE.paint.colors[color].toLowerCase()).toBe(expected);
    }
    expect(SHARE_FIGURE.paint.bibStrip.toLowerCase()).toBe(token("game-action"));
  });
});
