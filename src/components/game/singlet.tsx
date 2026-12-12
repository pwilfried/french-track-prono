import { useId } from "react";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

import { kitOf } from "./singlet-kits";

// The outline of the singlet, drawn on a 60 × 64 grid (mockup boards/1440/jeu/Singlet).
const OUTLINE =
  "M17 3 C20 11 40 11 43 3 L51 7 C47 17 47 24 52 31 L52 61 Q30 64 8 61 L8 31 C13 24 13 17 9 7 Z";

/**
 * An athlete's singlet in the colours of their country (#1456, game direction), their bib on the
 * chest. Decorative: the caller writes the country code before the name. An unknown country gets
 * the neutral singlet; a long bib number is squeezed to fit the patch.
 */
export function Singlet({
  country,
  bib = null,
  size = 56,
  loading = false,
  className = "",
}: {
  /** IOC code, as in the results (« FRA », « KEN »). */
  country: string | null;
  /** The number on the chest; the patch stays blank without one. */
  bib?: string | null;
  /** Width in px; the height follows. */
  size?: number;
  /** The athlete is on its way: a grey outline that pulses. */
  loading?: boolean;
  className?: string;
}) {
  const clip = useId();
  const kit = kitOf(country);
  const height = Math.round((size * 64) / 60);
  if (loading) {
    return (
      <svg
        role="img"
        aria-label={messages.game.singletLoading}
        aria-busy="true"
        width={size}
        height={height}
        viewBox="0 0 60 64"
        className={cn("block animate-pulse motion-reduce:animate-none", className)}
      >
        <path d={OUTLINE} fill="currentColor" opacity={0.25} />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      data-country={country ?? ""}
      data-pattern={kit.pattern}
      width={size}
      height={height}
      viewBox="0 0 60 64"
      className={cn("block shrink-0", className)}
    >
      <defs>
        <clipPath id={clip}>
          <path d={OUTLINE} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="60" height="64" fill={kit.base} />
        {kit.pattern === "diag" && <path d="M-4 40 L60 8 L60 22 L-4 54 Z" fill={kit.stripe} />}
        {kit.pattern === "band" && (
          <>
            <rect y="16" width="60" height="9" fill={kit.stripe} />
            <rect y="25" width="60" height="5" fill={kit.edge} />
          </>
        )}
        {kit.pattern === "side" && (
          <>
            <rect width="14" height="64" fill={kit.stripe} />
            <rect x="46" width="14" height="64" fill={kit.edge} />
          </>
        )}
        <rect
          x="17"
          y="34"
          width="26"
          height="18"
          rx="2"
          fill="#FFFFFF"
          stroke="rgb(0 0 0 / 0.25)"
          strokeWidth="0.8"
        />
        {bib && (
          <text
            x="30"
            y="48"
            textAnchor="middle"
            fontSize="14"
            fontWeight="900"
            fill="var(--game-bib-ink)"
            className="font-game"
            {...(bib.length > 3 ? { textLength: 22, lengthAdjust: "spacingAndGlyphs" } : {})}
          >
            {bib}
          </text>
        )}
      </g>
      <path d={OUTLINE} fill="none" stroke="rgb(0 0 0 / 0.35)" strokeWidth="1.2" />
    </svg>
  );
}
