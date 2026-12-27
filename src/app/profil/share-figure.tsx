import { Children, cloneElement, Fragment, isValidElement, type ReactNode } from "react";

import { figureOf } from "@/components/game/figure-outfit";
import { FigureDrawing, type FigurePaint } from "@/components/game/player-figure";
import type { Outfit } from "@/domain/outfit";

// The colours of the game tokens, fixed: the image renderer knows no CSS variable.
const PAINT: FigurePaint = {
  colors: {
    blue: "#084595",
    red: "#E03020",
    gold: "#FFC857",
    green: "#2BB673",
    white: "#FFFFFF",
    night: "#052B5C",
  },
  bibStrip: "#E03020",
  bibInk: "#111214",
};

/**
 * The athlete on a share card (#2587): the light disc colour of the app's heads behind them, and a
 * night outline, so every animal and every singlet colour stands out.
 */
export const SHARE_FIGURE = { paint: PAINT, backdrop: "#BCD0EE", outline: "#052B5C" };

type Props = { children?: ReactNode };

/**
 * Calls the small components of a drawing (eyes, pattern, accessory…) and unwraps the fragments:
 * the image renderer only knows SVG tags. `patch` is added to every tag.
 */
function intrinsic(node: ReactNode, patch?: object): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement<Props>(child)) return child;
    if (child.type === Fragment) return intrinsic(child.props.children, patch);
    if (typeof child.type === "function") {
      return intrinsic((child.type as (props: object) => ReactNode)(child.props), patch);
    }
    const { children } = child.props;
    return children === undefined
      ? cloneElement(child, patch)
      : cloneElement(child, patch, intrinsic(children, patch));
  });
}

/**
 * The player's athlete in their outfit, for a generated image: the bust of `PlayerFigure`,
 * `width` pixels wide. The renderer draws no text inside an SVG, so the bib number is written
 * over it, on the white of the chest bib.
 */
export function shareFigure(outfit: Outfit, width: number, numberFont?: string) {
  const figure = figureOf(outfit);
  const height = Math.round(width * 1.25);
  // One unit of the 120 × 150 grid of the figure.
  const unit = width / 120;
  return (
    <div style={{ display: "flex", position: "relative", width, height }}>
      <svg width={width} height={height} viewBox="0 0 120 150">
        {/* The same shapes with a thick stroke, under the figure: only their outer edge shows. */}
        {intrinsic(
          <FigureDrawing outfit={figure} paint={PAINT} clip="share-outline" part="silhouette" />,
          { stroke: SHARE_FIGURE.outline, strokeWidth: 3 },
        )}
        {intrinsic(<FigureDrawing outfit={figure} paint={PAINT} clip="share-singlet" />)}
      </svg>
      <div
        style={{
          position: "absolute",
          left: 37.9 * unit,
          top: 115 * unit,
          width: 44.2 * unit,
          height: 26.3 * unit,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: numberFont,
          fontWeight: 900,
          fontSize: 24.7 * unit,
          lineHeight: 1,
          color: PAINT.bibInk,
        }}
      >
        {String(figure.number)}
      </div>
    </div>
  );
}
