import { animalOf, BAND_ORDER, type Animal } from "./band";
import { competitionDay } from "./competition";
import type { DisciplineFamily } from "./discipline";
import { seasonOf, type SeasonCutover } from "./season";

/**
 * Personal bests (#1828): the player's best score on a final, discipline by discipline, women and
 * men together. The points are those of the general ranking (league jokers never count). Private:
 * only the player reads them. Computed on read from the points in the database, so a corrected
 * final changes the PB at once.
 */

/** One final the player has points on (general ranking), as the database gives it. */
export type PbFinal = {
  eventId: string;
  discipline: string;
  family: DisciplineFamily | null;
  /** ISO 8601. */
  startsAt: string;
  /** The last day of the competition (YYYY-MM-DD): its season. */
  competitionEndsOn: string;
  /** Where it ran: the city, else the competition's name. */
  place: string;
  points: number;
};

/** The PB of a discipline. */
export type PersonalBest = {
  discipline: string;
  family: DisciplineFamily | null;
  points: number;
  /** The first final that reached the best: equalling is not beating. */
  final: PbFinal;
  /** Finals played in the discipline. */
  played: number;
  /** Beaten (not a first score) on the player's last day of finals. */
  isNew: boolean;
};

const byTime = (a: PbFinal, b: PbFinal) =>
  a.startsAt.localeCompare(b.startsAt) || a.eventId.localeCompare(b.eventId);

function byDiscipline(finals: readonly PbFinal[]): Map<string, PbFinal[]> {
  const map = new Map<string, PbFinal[]>();
  for (const f of [...finals].sort(byTime)) {
    const list = map.get(f.discipline) ?? [];
    list.push(f);
    map.set(f.discipline, list);
  }
  return map;
}

/** The first final with the highest score, the finals in order. */
function bestOf(ordered: readonly PbFinal[]): PbFinal {
  return ordered.reduce((best, f) => (f.points > best.points ? f : best));
}

/** Every PB of the player, one per discipline played, by discipline name. */
export function personalBests(finals: readonly PbFinal[]): PersonalBest[] {
  if (finals.length === 0) return [];
  const lastDay = competitionDay([...finals].sort(byTime).at(-1)!.startsAt);
  return [...byDiscipline(finals)]
    .map(([discipline, ordered]) => {
      const best = bestOf(ordered);
      return {
        discipline,
        family: ordered[0]!.family,
        points: best.points,
        final: best,
        played: ordered.length,
        isNew: best !== ordered[0] && competitionDay(best.startsAt) === lastDay,
      };
    })
    .sort((a, b) => a.discipline.localeCompare(b.discipline, "fr", { numeric: true }));
}

/** « PB ! » on a result: the new score, how much it beats the old PB by, and where that was. */
export type NewPersonalBest = { points: number; gain: number; previous: PbFinal };

/**
 * Whether the final is a new PB: from the 2nd final of the discipline, a score above every earlier
 * one. The first score becomes the PB without a word; equalling is not beating.
 */
export function newPersonalBest(
  finals: readonly PbFinal[],
  eventId: string,
): NewPersonalBest | null {
  const mine = finals.find((f) => f.eventId === eventId);
  if (!mine) return null;
  const ordered = byDiscipline(finals).get(mine.discipline)!;
  const earlier = ordered.slice(0, ordered.indexOf(mine));
  if (earlier.length === 0) return null;
  const previous = bestOf(earlier);
  if (mine.points <= previous.points) return null;
  return { points: mine.points, gain: mine.points - previous.points, previous };
}

/** A family of « Mes PB »: an animal of the band, or relays and disciplines of unknown family. */
export type PersonalBestGroupKey = Animal | "other";
export type PersonalBestGroup = { key: PersonalBestGroupKey; bests: PersonalBest[] };

/** The PBs by animal of the band, in the band's order (sprint first), relays and others last. */
export function personalBestGroups(bests: readonly PersonalBest[]): PersonalBestGroup[] {
  const order: PersonalBestGroupKey[] = [...BAND_ORDER, "other"];
  const keyOf = (b: PersonalBest): PersonalBestGroupKey =>
    (b.family && animalOf(b.family)) || "other";
  return order
    .map((key) => ({ key, bests: bests.filter((b) => keyOf(b) === key) }))
    .filter((g) => g.bests.length > 0);
}

/** The page of one discipline: PB, SB of the season, every final latest first. */
export type DisciplineDetail = {
  discipline: string;
  family: DisciplineFamily | null;
  pb: number;
  /** Null without a final of the discipline in the season. */
  sb: number | null;
  played: number;
  finals: PbFinal[];
};

export function disciplineDetail(
  finals: readonly PbFinal[],
  discipline: string,
  season: number,
  cutover: SeasonCutover,
): DisciplineDetail | null {
  const ordered = byDiscipline(finals).get(discipline);
  if (!ordered) return null;
  const inSeason = ordered.filter((f) => seasonOf(f.competitionEndsOn, cutover) === season);
  return {
    discipline,
    family: ordered[0]!.family,
    pb: bestOf(ordered).points,
    sb: inSeason.length > 0 ? bestOf(inSeason).points : null,
    played: ordered.length,
    finals: [...ordered].reverse(),
  };
}
