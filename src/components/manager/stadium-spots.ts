import type { LineupPlace } from "@/domain/manager-lineup";

/**
 * Where the places of a lineup sit on the stadium seen from above (#775, #1440), as in the
 * validated game mock-up: in percent of the width (x) and of the height (y) of the stadium, two
 * cards per row. Sprint and hurdles on the track at the top, then jumps and throws on the grass,
 * then middle and long distance on the track at the bottom. Two places per family (#1017) fill the
 * eight spots; a family with more places than its zone takes the next free spot.
 */
export type StadiumSpot = { x: number; y: number };

/** The height of the stadium for a width of 1: an oval taller than wide, four rows of cards. */
export const STADIUM_RATIO = 1.6;

/** The width of a card, in percent of the stadium: two fit side by side on each row. */
export const CARD_WIDTH = 40;

const LEFT = 29;
const RIGHT = 71;
const SPRINT: StadiumSpot[] = [
  { x: LEFT, y: 11 },
  { x: RIGHT, y: 11 },
];
const JUMPS: StadiumSpot[] = [
  { x: LEFT, y: 35 },
  { x: RIGHT, y: 35 },
];
const THROWS: StadiumSpot[] = [
  { x: LEFT, y: 59 },
  { x: RIGHT, y: 59 },
];
const DISTANCE: StadiumSpot[] = [
  { x: LEFT, y: 86 },
  { x: RIGHT, y: 86 },
];

const ZONES: Record<LineupPlace, StadiumSpot[]> = {
  sprint: SPRINT,
  distance: DISTANCE,
  jumps: JUMPS,
  throws: THROWS,
};

/** Every spot, in the order a family that overflows its zone takes them. */
const ALL: StadiumSpot[] = [...SPRINT, ...JUMPS, ...THROWS, ...DISTANCE];

export const STADIUM_SPOTS = ALL.length;

/** One spot per place, in the order of the places; null for a place beyond the stadium. */
export function stadiumSpots(places: LineupPlace[]): (StadiumSpot | null)[] {
  const taken = new Set<StadiumSpot>();
  return places.map((place) => {
    const spot = ZONES[place].find((s) => !taken.has(s)) ?? ALL.find((s) => !taken.has(s)) ?? null;
    if (spot) taken.add(spot);
    return spot;
  });
}
