import { useId } from "react";

import { messages } from "@/app/messages.fr";
import { ANIMAL_DRAWINGS } from "@/components/band/animal-drawings";
import type { Animal } from "@/domain/band";
import type { BibColor } from "@/domain/bib";
import { cn } from "@/lib/utils";

import { FigureAccessory, type Accessory } from "./figure-accessories";
import { SINGLET_OUTLINE, SingletPatternShapes } from "./singlet";
import type { SingletPattern } from "./singlet-kits";

export { ACCESSORIES, type Accessory } from "./figure-accessories";

const text = messages.game;

/** What a player wears. */
export type Outfit = {
  animal: Animal;
  pattern: SingletPattern;
  /** The colour of the singlet, then of its pattern. */
  base: BibColor;
  stripe: BibColor;
  number: number;
  accessory: Accessory;
};

/** The bust (profile, podium), the round head (lists) or the singlet alone (choice of pattern). */
export type FigureView = "bust" | "head" | "shirt";

/** Under this width the number cannot be read, so the bib is not drawn. */
const BIB_MIN_SIZE = 60;

/** The colours a figure is painted with. */
export type FigurePaint = { colors: Record<BibColor, string>; bibStrip: string; bibInk: string };

// The colours of the bib tokens: a figure is an object, the same in both themes.
const TOKENS: FigurePaint = {
  colors: {
    blue: "var(--game-bib-blue)",
    red: "var(--game-action)",
    gold: "var(--game-gold)",
    green: "var(--game-win)",
    white: "#FFFFFF",
    night: "var(--game-night)",
  },
  bibStrip: "var(--game-action)",
  bibInk: "var(--game-bib-ink)",
};

// Everything sits on one 120 × 150 grid; a view is a window on it.
const VIEWS: Record<FigureView, { box: string; ratio: number; className: string }> = {
  bust: { box: "0 0 120 150", ratio: 1.25, className: "" },
  head: { box: "2 3 116 116", ratio: 1, className: "rounded-full bg-[#BCD0EE]" },
  shirt: { box: "17 80 86 88", ratio: 1, className: "" },
};

const SHOULDERS = "M42 78 C22 82 11 96 10 118 L7 156 H113 L110 118 C109 96 98 82 78 78";

/**
 * The player, drawn the same everywhere (#2580, mockup boards/2580/Perso): the head of their
 * animal, their singlet, their bib and their accessory. Named for screen readers unless the
 * player's name sits next to it (`decorative`).
 */
export function PlayerFigure({
  outfit,
  view = "bust",
  size = 120,
  decorative = false,
  loading = false,
  className = "",
}: {
  outfit: Outfit;
  view?: FigureView;
  /** Width in px; the height follows the view. */
  size?: number;
  decorative?: boolean;
  /** The outfit is on its way: a grey outline that pulses. */
  loading?: boolean;
  className?: string;
}) {
  const clip = useId();
  const { box, ratio, className: shape } = VIEWS[view];
  const frame = { width: size, height: Math.round(size * ratio), viewBox: box };

  if (loading) {
    return (
      <svg
        {...frame}
        role="img"
        aria-label={text.figureLoading}
        aria-busy="true"
        className={cn(
          "block shrink-0 animate-pulse motion-reduce:animate-none",
          view === "head" && "rounded-full",
          className,
        )}
      >
        <g fill="currentColor" opacity={0.25}>
          {view !== "shirt" && (
            <>
              <circle cx="60" cy="63" r="28" />
              <path d={`${SHOULDERS} Z`} />
            </>
          )}
          {view === "shirt" && <path d={SINGLET_OUTLINE} transform="translate(21 82) scale(1.3)" />}
        </g>
      </svg>
    );
  }

  const { animal, pattern, number, accessory } = outfit;
  const label =
    view === "shirt"
      ? text.figureShirt(text.figurePatterns[pattern])
      : text.figure(
          messages.band.animals[animal],
          number,
          accessory === "none" ? null : text.figureAccessories[accessory],
        );
  const a11y = decorative ? { "aria-hidden": true as const } : { role: "img", "aria-label": label };

  return (
    <svg
      {...frame}
      {...a11y}
      data-view={view}
      data-animal={animal}
      data-pattern={pattern}
      className={cn("block shrink-0", shape, className)}
    >
      <FigureDrawing
        outfit={outfit}
        paint={TOKENS}
        clip={clip}
        part={view === "shirt" ? "shirt" : "all"}
        bib={view !== "head" && size >= BIB_MIN_SIZE}
        number={number}
      />
    </svg>
  );
}

/**
 * The shapes of the figure on its 120 × 150 grid. No hook, so the share cards (#2587) can draw
 * them too. `silhouette` is the body and the head alone, the outer shape of a bust; `shirt` the
 * singlet alone. `number` is left out where the renderer cannot write it.
 */
export function FigureDrawing({
  outfit,
  paint,
  clip,
  part = "all",
  bib = true,
  number,
}: {
  outfit: Outfit;
  paint: FigurePaint;
  /** A unique id for the clip path of the singlet. */
  clip: string;
  part?: "all" | "silhouette" | "shirt";
  /** Whether the chest bib is drawn. */
  bib?: boolean;
  number?: number;
}) {
  const { animal, pattern, accessory } = outfit;
  const base = paint.colors[outfit.base];
  const stripe = paint.colors[outfit.stripe];
  const drawing = ANIMAL_DRAWINGS[animal];
  return (
    <>
      {part !== "shirt" && (
        <g data-part="body">
          <path d={`${SHOULDERS} Z`} fill={drawing.fur} />
          <path d={SHOULDERS} fill="none" stroke="rgb(5 43 92 / 0.35)" strokeWidth="1.4" />
          {part === "all" && drawing.coat}
        </g>
      )}
      {part !== "silhouette" && (
        <g transform="translate(21 82) scale(1.3)">
          <clipPath id={clip}>
            <path d={SINGLET_OUTLINE} />
          </clipPath>
          <g clipPath={`url(#${clip})`}>
            <rect width="60" height="66" fill={base} />
            {/* Side panels match; the thin line under an athlete's band is not part of a player's. */}
            <SingletPatternShapes
              kit={{ base, stripe, edge: pattern === "side" ? stripe : base, pattern }}
            />
            {/* The collar takes the colour of the pattern, a shade of the base on a plain one. */}
            <path
              d="M17 3 C20 11 40 11 43 3"
              fill="none"
              stroke={pattern === "plain" ? "rgb(0 0 0 / 0.18)" : stripe}
              strokeWidth="3"
            />
          </g>
          <path d={SINGLET_OUTLINE} fill="none" stroke="rgb(0 0 0 / 0.45)" strokeWidth="1.1" />
          {bib && <ChestBib number={number} paint={paint} />}
        </g>
      )}
      {part !== "shirt" && (
        <g data-part="head" transform="translate(12 6) scale(1.5)">
          {drawing.head}
          <FigureAccessory accessory={accessory} animal={animal} color={stripe} line={base} />
        </g>
      )}
    </>
  );
}

/** The bib pinned on the singlet: white paper, red strip, two pins. */
function ChestBib({ number, paint }: { number?: number; paint: FigurePaint }) {
  return (
    <g>
      <rect
        x="13"
        y="25.5"
        width="34"
        height="23.5"
        rx="1.6"
        fill="#FFFFFF"
        stroke="rgb(0 0 0 / 0.35)"
        strokeWidth="0.7"
      />
      <rect x="13" y="45.6" width="34" height="3.4" fill={paint.bibStrip} />
      <circle cx="15.4" cy="27.9" r="0.9" fill="#7D848F" />
      <circle cx="44.6" cy="27.9" r="0.9" fill="#7D848F" />
      {number !== undefined && (
        <text
          x="30"
          y="43.3"
          textAnchor="middle"
          fontSize="19"
          fontWeight="900"
          fill={paint.bibInk}
          className="font-game"
        >
          {number}
        </text>
      )}
    </g>
  );
}
