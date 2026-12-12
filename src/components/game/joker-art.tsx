import { cn } from "@/lib/utils";

/** The drawings of the joker cards (docs/DESIGN.md, game direction), one athletics object each. */
export const JOKER_ARTS = ["batons", "pistol", "mat", "binoculars", "blocks"] as const;
export type JokerArtKind = (typeof JOKER_ARTS)[number];

const INK = "var(--game-night)";
const RED = "var(--game-action)";
const CREAM = "var(--game-cream)";

/** Crossed relay batons, the starting pistol, a pole vault mat, binoculars, starting blocks. */
function Drawing({ kind }: { kind: JokerArtKind }) {
  switch (kind) {
    case "batons":
      return (
        <g>
          <rect
            x="10"
            y="27"
            width="44"
            height="10"
            rx="5"
            fill={RED}
            transform="rotate(-35 32 32)"
          />
          <rect
            x="10"
            y="27"
            width="44"
            height="10"
            rx="5"
            fill={CREAM}
            transform="rotate(35 32 32)"
          />
          <path d="M22 18l3 4M42 18l-3 4" transform="rotate(35 32 32)" />
        </g>
      );
    case "pistol":
      return (
        <g>
          <path d="M14 26h30v9H26l-3 15h-9l3-15h-3z" fill={INK} />
          <path d="M44 28h6" strokeWidth="3" />
          <path d="M26 35c2 3 5 3 7 0" />
          <circle cx="54" cy="20" r="4" fill={CREAM} />
          <circle cx="48" cy="14" r="3" fill={CREAM} />
          <circle cx="57" cy="11" r="2.5" fill={RED} stroke="none" />
        </g>
      );
    case "mat":
      return (
        <g>
          <path d="M14 12v26M50 12v26" />
          <path d="M10 16h44" stroke={RED} strokeWidth="3" />
          <rect x="6" y="38" width="52" height="16" rx="4" fill={CREAM} />
          <path d="M19 38v16M32 38v16M45 38v16" strokeWidth="1.6" />
        </g>
      );
    case "binoculars":
      return (
        <g>
          <circle cx="20" cy="38" r="11" fill={CREAM} />
          <circle cx="44" cy="38" r="11" fill={CREAM} />
          <circle cx="20" cy="38" r="5" fill={INK} />
          <circle cx="44" cy="38" r="5" fill={INK} />
          <path d="M26 28l2-10h8l2 10M29 34h6" />
          <circle cx="18" cy="36" r="1.6" fill="#FFFFFF" stroke="none" />
          <circle cx="42" cy="36" r="1.6" fill="#FFFFFF" stroke="none" />
        </g>
      );
    case "blocks":
      return (
        <g>
          <path d="M8 50h48" />
          <path d="M14 50l8-14h6l-4 14M32 50l8-14h6l-4 14" fill={CREAM} />
          <rect x="40" y="10" width="18" height="20" rx="3" fill={RED} />
          <text
            x="49"
            y="26"
            textAnchor="middle"
            fontSize="17"
            fontWeight="900"
            fill="#FFFFFF"
            stroke="none"
            className="font-game"
          >
            8
          </text>
        </g>
      );
  }
}

/** The line drawing of a joker card, on a 64 × 64 grid; decorative, the card names the joker. */
export function JokerArt({ kind, className = "" }: { kind: JokerArtKind; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-art={kind}
      viewBox="0 0 64 64"
      fill="none"
      stroke={INK}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("block", className)}
    >
      <Drawing kind={kind} />
    </svg>
  );
}
