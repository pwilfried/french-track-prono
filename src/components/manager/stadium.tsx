import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { DisciplineFamily } from "@/domain/discipline";
import type { LineupPlace } from "@/domain/manager-lineup";
import { managerFamilyOf } from "@/domain/manager-rules";
import { Animal } from "@/components/band/animal";
import { managerFamilyAnimal } from "@/domain/manager-band";
import { Swap } from "@/components/game/icons";
import { Singlet } from "@/components/game/singlet";
import { cn } from "@/lib/utils";

import { CARD_WIDTH, STADIUM_RATIO, stadiumSpots } from "./stadium-spots";

const W = 100;
const H = W * STADIUM_RATIO;
/** Where a place beyond the stadium sits: in rows of two under it. */
const EXTRA_ROW = 116;

/** The oval seen from above: the tartan track with a thin white line, the green field inside. */
function StadiumDrawing() {
  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full">
      <ellipse cx={W / 2} cy={H / 2} rx={W / 2 - 3} ry={H / 2} className="fill-game-tartan" />
      <ellipse
        cx={W / 2}
        cy={H / 2}
        rx={W / 2 - 5.5}
        ry={H / 2 - 2.5}
        fill="none"
        className="stroke-game-lane/70"
        strokeWidth={0.4}
      />
      <ellipse cx={W / 2} cy={H / 2} rx={W / 2 - 11} ry={H / 2 - 8} className="fill-field" />
    </svg>
  );
}

/**
 * The Manager stadium seen from above (#775), as in the validated mock-up: one spot per place of
 * the lineup at its place (races on the track, field events on the grass, `stadium-spots.ts`), the
 * same in the lineup and in both stadiums of a head-to-head. `spots` gives what stands on each
 * place, in their order.
 */
export function StadiumMap({
  label,
  places,
  spots,
}: {
  label: string;
  places: LineupPlace[];
  spots: ReactNode[];
}) {
  const positions = stadiumSpots(places);
  let extras = 0;
  const style = positions.map((p) => {
    const width = `${CARD_WIDTH}%`;
    if (p) return { width, left: `${p.x}%`, top: `${p.y}%` };
    const k = extras++;
    return {
      width,
      left: `${29 + 42 * (k % 2)}%`,
      top: `calc(100% + ${EXTRA_ROW / 2 + 8 + Math.floor(k / 2) * EXTRA_ROW}px)`,
    };
  });
  return (
    <div
      className="relative mx-auto w-full max-w-sm"
      style={{ marginBottom: extras > 0 ? Math.ceil(extras / 2) * EXTRA_ROW + 16 : undefined }}
    >
      <div className="relative" style={{ aspectRatio: `${W} / ${H}` }}>
        <StadiumDrawing />
        <ul aria-label={label} className="absolute inset-0">
          {spots.map((spot, i) => (
            <li key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={style[i]}>
              {spot}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const SPOT =
  "flex min-h-[78px] w-full flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-center";

/** The family tag (SPR, DEM, SAU, LAN) of an athlete, the same on every screen. */
export function FamilyTag({ family, className }: { family: DisciplineFamily; className?: string }) {
  const managerFamily = managerFamilyOf(family);
  return (
    <span
      className={cn(
        "rounded bg-game-night px-1 font-game text-[9px] font-black leading-4 tracking-wide text-game-gold",
        className,
      )}
    >
      {messages.team.codes[managerFamily ?? "sprint"]}
    </span>
  );
}

/**
 * An athlete on their spot (#775, #1440), game direction: their singlet in the colours of their
 * country, the family tag with the discipline in capitals, then the country code and the full
 * name in condensed capitals (never cut, it wraps), and in a head-to-head the points (« à venir »
 * until scored) with a gold frame when they win the duel of their place. With `label`, it reads
 * as an article.
 */
export function PlacedSpot({
  athlete,
  points,
  won = false,
  label,
  note,
}: {
  athlete: {
    name: string;
    discipline: string;
    family: DisciplineFamily;
    countryCode?: string | null;
  };
  /** In a lineup (#1035): « R » the designated substitute, « T » the tactical threshold. */
  note?: string;
  /** In a head-to-head: the athlete's points, null until scored. */
  points?: number | null;
  won?: boolean;
  label?: string;
}) {
  return (
    <span
      role={label ? "article" : undefined}
      aria-label={label}
      className={cn(
        SPOT,
        "bg-card text-card-foreground shadow-md ring-1 ring-border",
        won && "outline-3 outline-game-gold",
      )}
    >
      <span className="flex w-full items-center justify-center gap-1">
        <FamilyTag family={athlete.family} />
        <Singlet country={athlete.countryCode ?? null} size={26} />
      </span>
      <span className="w-full break-words font-game text-[10px] font-black uppercase leading-tight">
        {athlete.countryCode && (
          <span aria-hidden className="mr-0.5 text-muted-foreground">
            {athlete.countryCode}
          </span>
        )}
        {athlete.name}
      </span>
      <span className="flex w-full items-center justify-center gap-0.5 break-words text-[9px] font-bold leading-tight text-muted-foreground">
        <Animal
          kind={managerFamilyAnimal(managerFamilyOf(athlete.family) ?? "sprint")}
          className="size-4 shrink-0"
        />
        {athlete.discipline}
      </span>
      {note && (
        <span className="flex w-full items-center justify-center gap-0.5 break-words text-[9px] font-bold leading-tight">
          <Swap className="size-3 shrink-0" />
          {note}
        </span>
      )}
      {points !== undefined && (
        <span className="w-full truncate font-game text-[11px] font-bold leading-tight tabular-nums">
          {points === null ? messages.managerDuel.toCome : points}
        </span>
      )}
    </span>
  );
}

/** The animal of an athlete's family, next to their name in a list (#1440). */
export function SpotSwatch({ family }: { family: DisciplineFamily }) {
  return (
    <Animal
      kind={managerFamilyAnimal(managerFamilyOf(family) ?? "sprint")}
      className="size-11 shrink-0"
    />
  );
}

/**
 * An empty spot, dashed on the track or the grass: « + » and its family, or « Aucun athlète
 * engagé » when no athlete of the team can stand there (#936).
 */
export function EmptySpot({
  label,
  fillable,
  children,
}: {
  label: string;
  fillable: boolean;
  children?: ReactNode;
}) {
  return (
    <span
      className={cn(
        SPOT,
        "border-2 border-dashed font-bold text-field-foreground",
        fillable ? "border-white bg-black/25" : "border-white/40 bg-black/40",
      )}
    >
      <span
        aria-hidden
        className={fillable ? "text-lg leading-none" : "w-full text-[9px] leading-tight"}
      >
        {fillable ? messages.lineup.add : messages.lineup.nobody}
      </span>
      <span className="w-full truncate text-[9px] leading-tight">{label}</span>
      {children}
    </span>
  );
}

/**
 * A revealed card with two faces (#1588): its face, and a back (the night blue of the game) it
 * turns over from when it appears. Without motion (`prefers-reduced-motion`), only the face shows,
 * still.
 */
export function FlipCard({ children }: { children: ReactNode }) {
  return (
    <span className="block [perspective:600px]">
      <span className="grid [transform-style:preserve-3d] motion-safe:animate-card-flip">
        <span className="col-start-1 row-start-1 [backface-visibility:hidden]">{children}</span>
        <span
          aria-hidden
          className="col-start-1 row-start-1 hidden rounded-lg bg-game-night ring-1 ring-game-gold [backface-visibility:hidden] [transform:rotateY(180deg)] motion-safe:block"
        />
      </span>
    </span>
  );
}
