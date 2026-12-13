import { cn } from "@/lib/utils";

/** The drawings of the joker cards (docs/DESIGN.md, game direction), one athletics object each. */
export const JOKER_ARTS = ["batons", "pistol", "mat", "binoculars", "blocks"] as const;
/** The Manager jokers (boards/1480 `MJoker`): the scout keeps the binoculars above. */
export const MANAGER_JOKER_ARTS = [
  "armband",
  "false_start",
  "bench",
  "board",
  "stand",
  "stopwatch",
  "binoculars",
  "jersey",
] as const;
export type JokerArtKind = (typeof JOKER_ARTS)[number] | (typeof MANAGER_JOKER_ARTS)[number];
const GOLD = "var(--game-gold)";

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
    case "armband":
      return (
        <g>
          <path d="M12 22c8-4 32-4 40 0v20c-8 4-32 4-40 0z" fill={GOLD} />
          <path d="M12 26c8-4 32-4 40 0M12 38c8 4 32 4 40 0" strokeWidth="1.6" />
          <path d="M36 27c-2-2-8-2-9 3s3 7 9 4" stroke={RED} strokeWidth="3.2" />
        </g>
      );
    case "false_start":
      return (
        <g>
          <path d="M8 24h34v10H26l-3 16h-9l3-16H8z" fill={INK} />
          <path d="M42 26h6" strokeWidth="3" />
          <path d="M26 34c2 3 5 3 7 0" />
          <path d="M50 18l6-4M51 26h7M50 34l6 4" stroke={RED} strokeWidth="3" />
        </g>
      );
    case "bench":
      return (
        <g>
          <rect x="6" y="28" width="52" height="8" rx="2" fill={GOLD} />
          <rect x="6" y="16" width="52" height="8" rx="2" fill={CREAM} />
          <path d="M12 36v14M52 36v14M12 24v4M52 24v4" />
          <path d="M32 40v10M27 45h10" stroke={RED} strokeWidth="3.2" />
        </g>
      );
    case "board":
      return (
        <g>
          <rect x="14" y="10" width="36" height="46" rx="4" fill={CREAM} />
          <rect x="24" y="6" width="16" height="8" rx="2" fill={INK} />
          <circle cx="24" cy="26" r="3" fill={RED} stroke="none" />
          <path d="M34 22l6 6M40 22l-6 6" />
          <path d="M24 30c2 8 8 12 14 12" strokeDasharray="3 3" />
          <path d="M36 40l3 2-2 3" />
        </g>
      );
    case "stand":
      return (
        <g>
          <path d="M6 48l6-22h40l6 22z" fill={CREAM} />
          <path d="M10 40h44M8 46h48M12 34h40" strokeWidth="1.6" />
          <path d="M32 26V8" />
          <path d="M32 9h14l-4 5 4 5H32z" fill={RED} />
        </g>
      );
    case "stopwatch":
      return (
        <g>
          <circle cx="32" cy="36" r="20" fill={CREAM} />
          <rect x="27" y="8" width="10" height="6" rx="1.5" fill={INK} />
          <path d="M48 18l4-4" />
          <path d="M32 36V22" stroke={RED} strokeWidth="3.2" />
          <path d="M32 36l8 6" />
        </g>
      );
    case "jersey":
      return (
        <g>
          <path d="M10 18l12-6 6 4c2 2 6 2 8 0l6-4 12 6-4 10-6-2v22H20V26l-6 2z" fill={GOLD} />
          <path d="M24 38h18M37 33l5 5-5 5" stroke={RED} strokeWidth="3" />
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
