import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { DisciplineFamily } from "@/domain/discipline";
import type { AthleteForm } from "@/domain/manager-athlete-form";
import type { LineupPlace } from "@/domain/manager-lineup";
import { managerFamilyOf } from "@/domain/manager-rules";
import { Animal } from "@/components/band/animal";
import { managerFamilyAnimal } from "@/domain/manager-band";
import { Singlet } from "@/components/game/singlet";
import { cn } from "@/lib/utils";

import { stadiumBlocks, stadiumColumns, type StadiumBlock } from "./stadium-spots";

const text = messages.lineup;

/** A gap of 0.5 rem between two cards of a row. */
const GAP_REM = 0.5;

/** One family of the stadium: its name written on the track or the grass, then its cards. */
function FamilyBlock({
  block,
  columns,
  spots,
}: {
  block: StadiumBlock;
  columns: number;
  spots: ReactNode[];
}) {
  const name = text.zone[block.family];
  // A card is never wider than half the stadium, even alone on its row.
  const share = Math.max(columns, 2);
  const basis = `calc((100% - ${(share - 1) * GAP_REM}rem) / ${share})`;
  return (
    <li className="flex flex-col items-center gap-1.5">
      <p
        aria-hidden
        className={cn(
          "relative px-2 text-center font-game text-xs font-black uppercase tracking-wide text-white",
          block.zone !== "grass" && "bg-game-tartan",
        )}
      >
        {name}
      </p>
      <ul aria-label={name} className="flex w-full flex-wrap justify-center gap-2">
        {block.places.map((i) => (
          <li key={i} className="min-w-0" style={{ flexBasis: basis, maxWidth: basis }}>
            {spots[i]}
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * The Manager stadium (#775, #2099), as in the validated mock-up (boards/2099): built from the
 * places of the lineup, a block per family (`stadium-spots.ts`): sprint and hurdles on the track
 * at the top, the field events on the grass, middle and long distance on the track at the bottom,
 * one to three cards per row. The same in the lineup, in both stadiums of a head-to-head and in
 * the preview of the back-office. `spots` gives what stands on each place, in their order; each
 * family is a list named after it, so a screen reader says the family of every place.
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
  const blocks = stadiumBlocks(places);
  const columns = stadiumColumns(places);
  const grass = blocks.filter((b) => b.zone === "grass");
  const block = (b: StadiumBlock) => (
    <FamilyBlock key={b.family} block={b} columns={columns} spots={spots} />
  );
  return (
    <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-[2.5rem] bg-game-tartan px-2 py-4">
      <span
        aria-hidden
        className="absolute inset-1.5 rounded-[2.2rem] border border-game-lane/40"
      />
      <span aria-hidden className="absolute inset-3 rounded-[2rem] border border-game-lane/40" />
      <ul aria-label={label} className="relative flex flex-col gap-3">
        {blocks.filter((b) => b.zone === "top").map(block)}
        {grass.length > 0 && (
          <li>
            <ul className="flex flex-col gap-3 rounded-[2rem] border-2 border-white bg-field px-2 py-3">
              {grass.map(block)}
            </ul>
          </li>
        )}
        {blocks.filter((b) => b.zone === "bottom").map(block)}
      </ul>
    </div>
  );
}

/**
 * The average of an athlete in a gold pastille and their form over the last matchdays (#1457):
 * a bar per matchday, as high as the points against the best of the five, a flat dot where they
 * did not run. Nothing before their first matchday played.
 */
function FormLine({ form }: { form: AthleteForm }) {
  if (form.average === null) return null;
  const best = Math.max(1, ...form.form.map((p) => p ?? 0));
  return (
    <span
      role="img"
      aria-label={text.formLabel(form.average, form.form)}
      className="mt-0.5 flex w-full items-end justify-between gap-1 border-t border-white/25 pt-1"
    >
      <span
        aria-hidden
        className="rounded-full bg-game-gold px-1.5 font-game text-[11px] font-black leading-4 tabular-nums text-game-night"
      >
        {form.average}
      </span>
      <span aria-hidden className="flex h-4 items-end gap-0.5">
        {form.form.map((p, i) => (
          <span
            key={i}
            className={cn("w-1 rounded-sm", p === null ? "bg-white/30" : "bg-game-gold")}
            style={{ height: p === null ? 3 : `${Math.max(15, (p / best) * 100)}%` }}
          />
        ))}
      </span>
    </span>
  );
}

const PLATE =
  "relative flex w-full flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-center shadow-md";

/**
 * An athlete on their place (#775, #2099), game direction: their singlet in the colours of their
 * country above a night blue plate with their name and discipline (never cut, they wrap), the
 * « R » and « T » line when needed, and in a head-to-head the points (« à venir » until scored),
 * on a gold plate when they win the duel of their place. The family is written on the stadium,
 * not on the card. With `label`, it reads as an article.
 */
export function PlacedSpot({
  athlete,
  points,
  won = false,
  label,
  note,
  form,
}: {
  athlete: {
    name: string;
    discipline: string;
    family: DisciplineFamily;
    countryCode?: string | null;
  };
  /** In a lineup (#1035): « R » the designated substitute, « T » the tactical threshold. */
  note?: string;
  /** In a lineup (#1457): the average and the form of the athlete over the season. */
  form?: AthleteForm;
  /** In a head-to-head: the athlete's points, null until scored. */
  points?: number | null;
  won?: boolean;
  label?: string;
}) {
  return (
    <span
      role={label ? "article" : undefined}
      aria-label={label}
      className="flex w-full flex-col items-center"
    >
      <Singlet country={athlete.countryCode ?? null} size={40} className="-mb-2" />
      <span
        className={cn(PLATE, won ? "bg-game-gold text-game-night" : "bg-game-night text-white")}
      >
        {points !== undefined && (
          <span className="w-full break-words font-game text-lg font-black leading-none tabular-nums">
            {points === null ? messages.managerDuel.toCome : points}
          </span>
        )}
        <span className="w-full break-words text-[11px] font-bold leading-tight">
          {athlete.name}
        </span>
        <span className="w-full break-words text-[10px] leading-tight opacity-80">
          {athlete.discipline}
        </span>
        {form && <FormLine form={form} />}
        {note && (
          <span
            className={cn(
              "mt-0.5 w-full break-words border-t pt-0.5 text-[10px] font-bold leading-tight",
              won ? "border-game-night/25" : "border-white/25 text-game-gold",
            )}
          >
            {note}
          </span>
        )}
      </span>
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
 * An empty place (#936, #2099): a dashed singlet with « + » and « Choisir », or « Aucun athlète
 * engagé » when no athlete of the team can stand there.
 */
export function EmptySpot({ fillable, children }: { fillable: boolean; children?: ReactNode }) {
  return (
    <span className="flex w-full flex-col items-center">
      <span
        aria-hidden
        className={cn(
          "-mb-2 flex h-11 w-10 items-center justify-center rounded-md border-2 border-dashed text-lg font-bold leading-none text-white",
          fillable ? "border-white bg-black/20" : "border-white/40 bg-black/30",
        )}
      >
        {fillable ? text.add : null}
      </span>
      <span
        aria-hidden
        className={cn(
          PLATE,
          "text-[10px] font-bold leading-tight text-white",
          fillable ? "bg-game-night/85" : "bg-black/40",
        )}
      >
        <span className="w-full break-words">{fillable ? text.choose : text.nobody}</span>
      </span>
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
