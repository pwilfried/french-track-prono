import type { LineupPlace } from "@/domain/manager-lineup";

/**
 * How the stadium of a lineup is laid out (#775, #2099), as in the validated mock-up
 * (boards/2099): built from the places alone, no position typed in. Sprint and hurdles on the
 * track at the top, the field events on the grass in the middle (together, or jumps then throws),
 * middle and long distance on the track at the bottom; one block per family, its cards in rows of
 * one to three, the height follows.
 */
export type StadiumZone = "top" | "grass" | "bottom";

/** A family on the stadium, and the indexes of its places in the lineup, in their order. */
export type StadiumBlock = { family: LineupPlace; zone: StadiumZone; places: number[] };

const ZONE: Record<LineupPlace, StadiumZone> = {
  sprint: "top",
  field: "grass",
  jumps: "grass",
  throws: "grass",
  distance: "bottom",
};

const ORDER: StadiumZone[] = ["top", "grass", "bottom"];

/** The most cards side by side on a row. */
export const MAX_COLUMNS = 3;

/** The blocks of the stadium, top to bottom; on the grass, in the order of the families. */
export function stadiumBlocks(places: LineupPlace[]): StadiumBlock[] {
  const blocks: StadiumBlock[] = [];
  places.forEach((family, i) => {
    const block = blocks.find((b) => b.family === family);
    if (block) block.places.push(i);
    else blocks.push({ family, zone: ZONE[family], places: [i] });
  });
  return ORDER.flatMap((zone) => blocks.filter((b) => b.zone === zone));
}

/** How many cards a row holds: the places of the largest family, one to three. */
export function stadiumColumns(places: LineupPlace[]): number {
  const counts = new Map<LineupPlace, number>();
  for (const p of places) counts.set(p, (counts.get(p) ?? 0) + 1);
  return Math.min(MAX_COLUMNS, Math.max(1, ...counts.values()));
}
