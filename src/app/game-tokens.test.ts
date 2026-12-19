import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(join(__dirname, "globals.css"), "utf8");

const DARK_THEME = "@media (prefers-color-scheme: dark) {\n  :root {";
const NIGHT_SCOPE = ".game-night,\n.game-night-tokens {";

/** The light theme (`:root`), the dark theme and the night kept by the screens of #1548. */
const scopes = {
  light: css.slice(0, css.indexOf(DARK_THEME)),
  dark: css.slice(css.indexOf(DARK_THEME), css.indexOf(NIGHT_SCOPE)),
  night: css.slice(css.indexOf(NIGHT_SCOPE), css.indexOf("@theme inline")),
};
type Scope = keyof typeof scopes;

function find(scope: Scope, name: string): string | undefined {
  return new RegExp(`--game-${name}:\\s*(#[0-9a-fA-F]{6});`).exec(scopes[scope])?.[1];
}

/** The value of a `--game-*` token in a theme, as `#RRGGBB`: a game object keeps its light value. */
function token(name: string, scope: Scope = "light"): string {
  const value = find(scope, name) ?? find("light", name);
  if (!value) throw new Error(`missing token --game-${name}`);
  return value.toUpperCase();
}

/** The `--game-*` tokens given a dark value. */
function darkTokens(): string[] {
  return [...scopes.dark.matchAll(/--game-([a-z-]+):/g)].map((m) => m[1]);
}

const BACKGROUNDS = ["night", "card", "nav"] as const;
const LIGHT_BACKGROUNDS = ["page", "card", "nav", "highlight"] as const;

describe("the colour tokens of the game direction", () => {
  it("defines the colours of docs/DESIGN.md", () => {
    expect(token("night")).toBe("#052B5C");
    expect(token("card", "dark")).toBe("#0A3A7A");
    expect(token("nav", "dark")).toBe("#041F45");
    expect(token("tartan")).toBe("#C24A33");
    expect(token("action")).toBe("#E03020");
    expect(token("gold")).toBe("#FFC857");
    expect(token("cream")).toBe("#FDFBF5");
  });

  it.each(["ink", "ink-soft", "ink-muted", "gold-text", "alert-text", "copper-text"])(
    "keeps the %s text AA on the night, card and nav backgrounds",
    (ink) => {
      for (const background of BACKGROUNDS) {
        expect(contrastRatio(token(ink, "dark"), token(background, "dark"))).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    },
  );

  it("keeps the section title AA on the secondary sections it is written on", () => {
    expect(
      contrastRatio(token("section-title", "dark"), token("nav", "dark")),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the green of points won AA on the page and at least 3:1 (large numbers) on a card", () => {
    expect(contrastRatio(token("win-text", "dark"), token("night"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("win-text", "dark"), token("nav", "dark"))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(token("win-text", "dark"), token("card", "dark"))).toBeGreaterThanOrEqual(
      3,
    );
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

describe("the light variant of the game direction (#1546)", () => {
  it("sits on the cream of Home, with white cards and beige inner tiles", () => {
    expect(token("page")).toBe("#FDFBF5");
    expect(token("card")).toBe("#FFFFFF");
    expect(token("line")).toBe("#E0D9C6");
    expect(token("nav")).toBe("#F1EDE1");
    expect(token("ink")).toBe("#052B5C");
  });

  it.each(["ink", "ink-soft", "ink-muted", "section-title", "gold-text", "win-text", "alert-text"])(
    "keeps the %s text AA on the page, the cards, the inner tiles and the player's row",
    (ink) => {
      for (const background of LIGHT_BACKGROUNDS) {
        expect(contrastRatio(token(ink), token(background))).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(["gold", "silver", "bronze"])(
    "keeps the dark ink of the %s medal at least 3:1 (strokes, icons) on a card and a tile",
    (metal) => {
      expect(contrastRatio(token(`medal-${metal}-ink`), token("card"))).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(token(`medal-${metal}-ink`), token("inset"))).toBeGreaterThanOrEqual(3);
    },
  );

  it("draws the gold curve at least 3:1 on a card", () => {
    expect(contrastRatio(token("gold-stroke"), token("card"))).toBeGreaterThanOrEqual(3);
  });

  it("writes night on the gold pill of points and on the green pill of points won", () => {
    expect(contrastRatio(token("night"), token("gold"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("night"), token("win"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the view switch AA: soft ink on its track, white on the chosen night segment", () => {
    expect(contrastRatio(token("track-ink"), token("track"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("tab-ink"), token("tab"))).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(token("track-ink", "dark"), token("track", "dark")),
    ).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("tab-ink", "dark"), token("tab", "dark"))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("keeps the night of the dark theme as it was", () => {
    expect(token("page", "dark")).toBe("#052B5C");
    expect(token("ink", "dark")).toBe("#F8F8F8");
    expect(token("ink-soft", "dark")).toBe("#B7C6E0");
    expect(token("ink-muted", "dark")).toBe("#9DB0D0");
    expect(token("section-title", "dark")).toBe("#7E93B8");
    expect(token("gold-text", "dark")).toBe("#FFC857");
    expect(token("win-text", "dark")).toBe("#2BB673");
    expect(token("alert-text", "dark")).toBe("#FF8A7D");
    expect(token("highlight", "dark")).toBe("#052B5C");
    expect(token("inset", "dark")).toBe("#052B5C");
    expect(token("medal-gold-ink", "dark")).toBe("#E9B949");
    expect(token("medal-silver-ink", "dark")).toBe("#C9CDD3");
    expect(token("medal-bronze-ink", "dark")).toBe("#B9774A");
  });

  it("keeps the screens not yet moved (#1548) on the same night as the dark theme", () => {
    expect(darkTokens().length).toBeGreaterThan(10);
    for (const name of darkTokens()) {
      expect(token(name, "night"), name).toBe(token(name, "dark"));
    }
  });
});
