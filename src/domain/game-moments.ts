import { BAND_ORDER, type Animal } from "./band";
import type { Bib } from "./bib";
import { familyRankingShown } from "./family-ranking";

/**
 * The big moments of the whole game (#1992), shown to every player in « Ma communauté ». The texts
 * live in the messages file; a moment holds facts only. In the order of the screen: the biggest
 * first.
 */
export const GAME_MOMENT_KINDS = [
  "season_podium",
  "new_leader",
  "rare_podium",
  "season_club",
  "club_leader",
  "family_leader",
] as const;
export type GameMomentKind = (typeof GAME_MOMENT_KINDS)[number];

export const isGameMomentKind = (kind: string): kind is GameMomentKind =>
  (GAME_MOMENT_KINDS as readonly string[]).includes(kind);

/** A perfect podium is rare when fewer than 2 % of at least 50 predictions found it. */
export const RARE_PODIUM = { maxShare: 0.02, minPredictions: 50 } as const;

/** One of the first lines of a ranking: a player, or a club ranked on its average. */
export type Contender = { id: string; points: number; rank: number };

/**
 * The first two lines of a ranking at the end of the evening before and at the end of this one, in
 * the order of the ranking: enough to know whether one player is alone in 1st place, and who
 * follows.
 */
export type Standing = { before: Contender[]; after: Contender[] };

/** An evening of the game (a competition day, Paris time), as the database adds it up. */
export type GameEvening = {
  /** YYYY-MM-DD. */
  day: string;
  /** No final of the season was scored before this evening. */
  firstOfSeason: boolean;
  general: Standing;
  /** The ranking of each family of the band, with the players who agreed to appear in it. */
  families: { animal: Animal; players: number; standing: Standing }[];
  clubs: Standing;
  /** Each final of the evening: its predictions and the players who found the perfect podium. */
  podiums: { eventId: string; predictions: number; finders: number }[];
};

/**
 * A big moment to publish. `key` names the fact: a new n° 1 is named by its evening (and family),
 * so an evening tells one at most, the one at its end; a rare podium by its event.
 */
export type GameMoment = {
  key: string;
  kind: GameMomentKind;
  day: string;
  /** The new n° 1: a player, or a club. */
  subjectId?: string;
  points?: number;
  /** The one just behind the new n° 1, when there is one. */
  otherId?: string;
  otherPoints?: number;
  animal?: Animal;
  eventId?: string;
  finders?: number;
  predictions?: number;
  /** A moment of the end of the season: its season, and its podium. */
  season?: number;
  podium?: Contender[];
};

export function isRarePodium(p: { predictions: number; finders: number }): boolean {
  return (
    p.finders > 0 &&
    p.predictions >= RARE_PODIUM.minPredictions &&
    p.finders < p.predictions * RARE_PODIUM.maxShare
  );
}

/** The one alone in 1st place with points; null when nobody scored or several share it. */
function leaderOf(lines: Contender[]): Contender | null {
  const [first, second] = lines;
  if (!first || first.rank !== 1 || first.points <= 0) return null;
  return second && second.rank === 1 ? null : first;
}

/** The new n° 1 of a ranking at the end of the evening, if it changed; none on the first evening. */
function newLeader(
  standing: Standing,
  firstOfSeason: boolean,
): Pick<GameMoment, "subjectId" | "points" | "otherId" | "otherPoints"> | null {
  if (firstOfSeason) return null;
  const now = leaderOf(standing.after);
  if (!now || now.id === leaderOf(standing.before)?.id) return null;
  const next = standing.after[1];
  return {
    subjectId: now.id,
    points: now.points,
    ...(next ? { otherId: next.id, otherPoints: next.points } : {}),
  };
}

/**
 * The big moments of an evening: the new n° 1 of the general ranking, of each family shown and of
 * the club ranking, and the rare perfect podiums. Pure: the same evening gives the same moments.
 */
export function gameMoments(evening: GameEvening): GameMoment[] {
  const { day, firstOfSeason } = evening;
  const moments: GameMoment[] = [];
  const general = newLeader(evening.general, firstOfSeason);
  if (general) moments.push({ key: `new_leader:${day}`, kind: "new_leader", day, ...general });
  for (const p of evening.podiums.filter(isRarePodium)) {
    moments.push({
      key: `rare_podium:${p.eventId}`,
      kind: "rare_podium",
      day,
      eventId: p.eventId,
      finders: p.finders,
      predictions: p.predictions,
    });
  }
  const club = newLeader(evening.clubs, firstOfSeason);
  if (club) moments.push({ key: `club_leader:${day}`, kind: "club_leader", day, ...club });
  for (const family of evening.families) {
    if (!familyRankingShown(family.players)) continue;
    const leader = newLeader(family.standing, firstOfSeason);
    if (!leader) continue;
    moments.push({
      key: `family_leader:${family.animal}:${day}`,
      kind: "family_leader",
      day,
      animal: family.animal,
      ...leader,
    });
  }
  return moments;
}

/**
 * The general ranking of a season once it is over, as the database adds it up: its first three
 * lines (a tie can share a step), and the first two clubs ranked on their average.
 */
export type GameSeason = {
  season: number;
  /** YYYY-MM-DD: the last day of the season, the evening its moments are told on. */
  day: string;
  podium: Contender[];
  clubs: Contender[];
};

/**
 * The moments of the end of a season (#1992): its podium (the players with points among its first
 * three), and the club of the season when one club is alone in 1st place. Named by the season: the
 * trophies drawn again tell the same facts.
 */
export function seasonMoments(s: GameSeason): GameMoment[] {
  const moments: GameMoment[] = [];
  const podium = s.podium.filter((c) => c.rank <= 3 && c.points > 0).slice(0, 3);
  if (podium.length > 0) {
    moments.push({
      key: `season_podium:${s.season}`,
      kind: "season_podium",
      day: s.day,
      season: s.season,
      podium,
    });
  }
  const club = leaderOf(s.clubs);
  if (club) {
    moments.push({
      key: `season_club:${s.season}`,
      kind: "season_club",
      day: s.day,
      season: s.season,
      subjectId: club.id,
      points: club.points,
    });
  }
  return moments;
}

/** A step of the podium of the season, as the community shows it. */
export type ShownPodiumStep = {
  pseudo: string;
  bib: Bib;
  points: number;
  rank: number;
  isMe: boolean;
};

/** A published moment as the community shows it: pseudos and bibs, never an id. */
export type ShownGameMoment = {
  key: string;
  kind: GameMomentKind;
  day: string;
  /** Absent for a moment of the end of the season. */
  competitionName?: string;
  competitionSlug?: string;
  /** The reader is the new n° 1, plays for the new 1st club, or found the rare podium. */
  isMe: boolean;
  pseudo?: string;
  bib?: Bib;
  points?: number;
  /** Absent when the one behind is gone (blocked, deleted). */
  otherPseudo?: string;
  otherPoints?: number;
  clubName?: string;
  otherClubName?: string;
  animal?: Animal;
  /** A rare podium: its final, by the slug of its page. */
  eventSlug?: string;
  discipline?: string;
  gender?: "F" | "M" | "X";
  finders?: number;
  predictions?: number;
  season?: number;
  /** The podium of the season, without a blocked or deleted player. */
  podium?: ShownPodiumStep[];
};

/** A line of the section: a moment, or the families of one evening gathered. */
export type GameMomentRow =
  ShownGameMoment | { key: string; kind: "families"; day: string; families: ShownGameMoment[] };

/** The section « Dans tout le jeu »: the last evening, its biggest moment, then the others. */
export type GameMomentsView = {
  day: string;
  /** Absent when the screen tells the end of the season. */
  competitionName?: string;
  hero: ShownGameMoment;
  rows: GameMomentRow[];
};

const order = (m: ShownGameMoment) => GAME_MOMENT_KINDS.indexOf(m.kind);
const animalOrder = (m: ShownGameMoment) => (m.animal ? BAND_ORDER.indexOf(m.animal) : 0);

/**
 * The section of the community (#1992): the biggest moment of the last evening with one (season
 * podium, new n° 1, rare podium, club of the season, new 1st club, family) on the screen, then every other moment, latest evening first, the
 * families of one evening on one line. Null without any moment: no section.
 */
export function gameMomentsView(moments: readonly ShownGameMoment[]): GameMomentsView | null {
  if (moments.length === 0) return null;
  const sorted = [...moments].sort(
    (a, b) =>
      b.day.localeCompare(a.day) ||
      order(a) - order(b) ||
      animalOrder(a) - animalOrder(b) ||
      a.key.localeCompare(b.key),
  );
  const [hero, ...rest] = sorted;
  const rows: GameMomentRow[] = [];
  for (const moment of rest) {
    if (moment.kind !== "family_leader") {
      rows.push(moment);
      continue;
    }
    const key = `families:${moment.day}`;
    const group = rows.find((r) => r.key === key);
    if (group && group.kind === "families") group.families.push(moment);
    else rows.push({ key, kind: "families", day: moment.day, families: [moment] });
  }
  return { day: hero.day, competitionName: hero.competitionName, hero, rows };
}
