import type { NationalTeamRules } from "./national-team";
import type { PickableAthlete } from "./national-team-picks";
import { linkMeetingRows, matchKey, readPastedMeeting } from "./race-history";
import { sexToTell } from "./same-athlete";

/**
 * The real French selection of « Ma sélection » (#2343, boards/2098 overviews 5 and 8): the names
 * the admin pastes, then what the announcement gives each picked athlete.
 */

/** Longest paste, and most athletes in a selection (the database has the same bound). */
export const SELECTION_TEXT_MAX = 10_000;
export const SELECTION_MAX = 200;

/**
 * Fewest players to name a great absent: among three, its share would tell a player who the others
 * picked, which only the members of their leagues may see. Same margin as the Spy (#1518).
 */
export const GREAT_ABSENT_MIN_PLAYERS = 4;

/** The teams of the players once locked: how many players, and how many picked each athlete. */
export type PickCounts = {
  players: number;
  counts: { athleteId: string; name: string; picks: number }[];
};

/** A selected athlete, with the points they give at the announcement to who picked them. */
export type SelectedAthlete = { athleteId: string; points: number; rare: boolean };

export type AnnouncementPoints = {
  selected: SelectedAthlete[];
  /** « Le grand absent »: the most picked athlete who is not selected, and by how many players. */
  greatAbsent: { athleteId: string; percent: number } | null;
};

export type AnnouncementRules = Pick<
  NationalTeamRules,
  "selectionPoints" | "rareBonus" | "rareBelowPercent" | "rareMinPlayers"
>;

/** What the announcement gives, from the rules frozen by the publication and the locked teams. */
export function announce(
  rules: AnnouncementRules,
  { players, counts }: PickCounts,
  selectedIds: readonly string[],
): AnnouncementPoints {
  const picksOf = new Map(counts.map((c) => [c.athleteId, c.picks]));
  const isRare = (picks: number) =>
    rules.rareBonus > 0 &&
    players >= rules.rareMinPlayers &&
    picks > 0 &&
    picks * 100 < rules.rareBelowPercent * players;
  const chosen = new Set(selectedIds);
  const [absent] = counts
    .filter((c) => c.picks > 0 && !chosen.has(c.athleteId))
    // One name only: on a tie, the first in alphabetical order.
    .sort((a, b) => b.picks - a.picks || a.name.localeCompare(b.name, "fr"));
  return {
    selected: [...chosen].map((athleteId) => {
      const rare = isRare(picksOf.get(athleteId) ?? 0);
      return { athleteId, points: rules.selectionPoints + (rare ? rules.rareBonus : 0), rare };
    }),
    greatAbsent:
      absent && players >= GREAT_ABSENT_MIN_PLAYERS
        ? {
            athleteId: absent.athleteId,
            percent: Math.max(1, Math.round((absent.picks * 100) / players)),
          }
        : null,
  };
}

/** What the announcement gives a player: how many of their athletes go, and their points. */
export function announcementResult(
  picks: readonly Pick<PickableAthlete, "athleteId">[],
  selected: readonly SelectedAthlete[],
): { going: number; points: number; rare: number } {
  const mine = selected.filter((s) => picks.some((p) => p.athleteId === s.athleteId));
  return {
    going: mine.length,
    points: mine.reduce((sum, s) => sum + s.points, 0),
    rare: mine.filter((s) => s.rare).length,
  };
}

/** A French athlete of the app, with the other spellings of their name the imports kept. */
export type FrenchAthlete = PickableAthlete & { variants: string[] };

/** The admin's answer to « C'est Elsa Garnier ? » about a name read. */
export type NameAnswer = { name: string; athleteId: string; same: boolean };

/** A name read: an athlete of the app, one to confirm, or nobody the app knows. */
export type AnnouncedLine =
  | { name: string; status: "recognised"; athlete: FrenchAthlete }
  | { name: string; status: "toCheck"; athlete: FrenchAthlete }
  | { name: string; status: "missing" };

/**
 * The pasted names, one per line, linked to the French athletes as the other imports do
 * (`linkMeetingRows`): an exact name is recognised; a close one, or a name two athletes share, is
 * asked about one athlete at a time, until a yes or nobody is left. `selected`: the athletes
 * already published, who settle a shared name. A man and a woman of the same name are told apart by
 * the event after the comma (« Camille Homo, femmes », #3343). `unreadable`: the lines that are not a name.
 */
export function readAnnouncedNames(
  text: string,
  french: readonly FrenchAthlete[],
  answers: readonly NameAnswer[] = [],
  selected: readonly string[] = [],
): { lines: AnnouncedLine[]; unreadable: string[] } {
  const unreadable: string[] = [];
  const rows = text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      const read = readPastedMeeting(line);
      if ("rows" in read) return read.rows;
      unreadable.push(line.trim());
      return [];
    });
  const byId = new Map(french.map((a) => [a.athleteId, a]));
  const catalogue = french.flatMap(({ athleteId, name, gender, variants }) =>
    [name, ...variants].map((known) => ({
      athleteId,
      slug: "",
      name: known,
      countryCode: "FRA",
      birthDate: null,
      gender,
    })),
  );
  const lines = linkMeetingRows(rows, catalogue).map((line): AnnouncedLine => {
    const { name } = line;
    if (line.status === "linked") {
      return { name, status: "recognised", athlete: byId.get(line.athlete.athleteId)! };
    }
    const answered = (athleteId: string) =>
      answers.find((a) => a.name === name && a.athleteId === athleteId)?.same;
    const possible = line.suggestions.filter((a) => answered(a.athleteId) !== false);
    const already = possible.filter(
      (a) => selected.includes(a.athleteId) && matchKey(a.name) === matchKey(name),
    );
    const sure =
      possible.find((a) => answered(a.athleteId)) ?? (already.length === 1 ? already[0] : null);
    const athlete = byId.get((sure ?? possible[0])?.athleteId ?? "");
    if (!athlete) return { name, status: "missing" };
    return { name, status: sure ? "recognised" : "toCheck", athlete };
  });
  // Two spellings of one athlete are one line; a man and a woman to create, one after the other.
  const seen = new Set<string>();
  return {
    lines: lines.filter((line) => {
      if (line.status === "toCheck") return true;
      const key = line.status === "missing" ? matchKey(line.name) : `#${line.athlete.athleteId}`;
      const again = seen.has(key);
      seen.add(key);
      return !again;
    }),
    unreadable,
  };
}

type Named = Pick<FrenchAthlete, "name" | "gender">;

/** The sex of an athlete another French one of the other sex shares the name of, else null. */
export const namesakeSex = (athlete: Named, french: readonly Named[]) =>
  sexToTell(
    athlete,
    null,
    french.filter((other) => matchKey(other.name) === matchKey(athlete.name)),
  );

/**
 * The sex to say when asking whether a name read is this athlete: the exact name, asked about, does
 * not tell who is meant; nor does any name when a man and a woman share it.
 */
export const sexToSay = (read: string, athlete: Named, french: readonly Named[]) =>
  matchKey(read) === matchKey(athlete.name) ? athlete.gender : namesakeSex(athlete, french);

/** Who a new publication brings in and takes out. */
export function selectionChanges<T>(before: readonly T[], after: readonly T[]) {
  return {
    added: after.filter((a) => !before.includes(a)),
    removed: before.filter((b) => !after.includes(b)),
  };
}
