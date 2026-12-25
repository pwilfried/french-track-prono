import { animalOrHare, BAND_ORDER, type Animal } from "./band";
import { competitionDay } from "./competition";
import type { DisciplineFamily } from "./discipline";
import { rankPlayers, totalsOf } from "./ranking";
import type { ScoreReason } from "./scoring";
import { seasonOf, type SeasonCutover } from "./season";

/**
 * Season trophies (#822), rules of docs/decisions/badges-et-trophees.md (#807). A trophy is a
 * statuette: it rewards a final ranking (a predictions league, a Manager league, a game of a
 * championship, the general ranking) or a feat, belongs to a season (the athletics season, src/domain/season.ts) and can be won again the
 * next one. Players still equal in a ranking share its rank, so they share its metal (1, 2, 2, 4:
 * gold, silver, silver, nothing). A player without any point never gets a trophy.
 */

export type Metal = "gold" | "silver" | "bronze";

/** Every kind of trophy, in the order of a shelf. */
export const TROPHY_KINDS = [
  "general",
  "league",
  "manager",
  "pentathlon",
  "national_team",
  "chrono",
  "record",
  "witness",
] as const;
export type TrophyKind = (typeof TROPHY_KINDS)[number];

export type Trophy = {
  userId: string;
  season: number;
  kind: TrophyKind;
  /** Null for a feat (Chrono figé, Record de ligue, Témoin d'or). */
  metal: Metal | null;
  /**
   * The predictions or Manager league, or the championship of its game; null for the general
   * ranking and the Témoin d'or.
   */
  leagueId: string | null;
  /** Its name when the trophy was won: it stays if the league is renamed or deleted. */
  leagueName: string | null;
  /** The statuette's animal: the league's family for a predictions league, the hare for Manager. */
  animal: Animal | null;
  /**
   * The feat in points, told when it is announced (#1134): the best evening of a Chrono figé, the
   * total that beat the Record de ligue. Not kept with the trophy.
   */
  points?: number;
};

/** A score line a trophy is drawn from. */
export type TrophyLine = {
  userId: string;
  points: number;
  reasons: ScoreReason[];
  /** ISO 8601: its competition day (« soirée ») is read from it. */
  eventStartsAt: string;
  eventFamily?: DisciplineFamily;
  competitionSlug?: string;
};

/** A competition known by its slug and its last day (YYYY-MM-DD). */
export type SeasonCompetition = { slug: string; endsOn: string };

/**
 * The animal of the family most played in a league: the one with the most score lines (an
 * animal carrying two families adds them up); a tie goes to the first animal of the list, no
 * line at all to the hare.
 */
export function mostPlayedAnimal(lines: Pick<TrophyLine, "eventFamily">[]): Animal {
  const count = new Map<Animal, number>();
  for (const l of lines) {
    if (!l.eventFamily) continue;
    const animal = animalOrHare(l.eventFamily);
    count.set(animal, (count.get(animal) ?? 0) + 1);
  }
  let best: Animal = "lievre";
  let most = 0;
  for (const animal of BAND_ORDER) {
    const n = count.get(animal) ?? 0;
    if (n > most) [best, most] = [animal, n];
  }
  return best;
}

/** Final podium of a league: gold, silver, bronze for the ranks 1, 2 and 3. */
export function podiumMetal(rank: number): Metal | null {
  return rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : null;
}

/** Laurel of the general ranking: gold for the 1st, silver for the 2nd and 3rd, bronze to the 10th. */
export function generalMetal(rank: number): Metal | null {
  return rank === 1 ? "gold" : rank <= 3 ? "silver" : rank <= 10 ? "bronze" : null;
}

/** A competition is over the day after its last day (`today`: YYYY-MM-DD, Paris time). */
export function competitionOver(competition: SeasonCompetition, today: string): boolean {
  return competition.endsOn < today;
}

/** A league is over once each of its competitions is; a league without any never is. */
export function leagueOver(competitions: SeasonCompetition[], today: string): boolean {
  return competitions.length > 0 && competitions.every((c) => competitionOver(c, today));
}

/** The season of a league: the season of the last day of its last competition. */
export function leagueSeason(competitions: SeasonCompetition[], cutover: SeasonCutover): number {
  return seasonOf(
    competitions.reduce((max, c) => (c.endsOn > max ? c.endsOn : max), ""),
    cutover,
  );
}

const ranked = (lines: TrophyLine[], userIds: string[] = []) =>
  rankPlayers(
    totalsOf(
      [...userIds.map((userId) => ({ userId, points: 0, reasons: [] })), ...lines],
      () => "",
    ),
  );

/** The players holding the best total of each group, when it is above 0. */
const bestOf = (totals: Map<string, number>): string[] => {
  const best = Math.max(0, ...totals.values());
  return best > 0 ? [...totals].filter(([, p]) => p === best).map(([userId]) => userId) : [];
};

const sumBy = (lines: TrophyLine[], key: (l: TrophyLine) => string) => {
  const groups = new Map<string, Map<string, number>>();
  for (const l of lines) {
    const group = groups.get(key(l)) ?? new Map<string, number>();
    group.set(l.userId, (group.get(l.userId) ?? 0) + l.points);
    groups.set(key(l), group);
  }
  return groups;
};

/** The minimum of players for the podium of a predictions league (#807). */
export const LEAGUE_PODIUM_MIN_PLAYERS = 4;

export type FinishedLeague = {
  id: string;
  name: string;
  season: number;
  memberIds: string[];
  /** The lines the league counts (its members, competitions, families and entry dates). */
  lines: TrophyLine[];
  competitions: SeasonCompetition[];
};

/**
 * The trophies of a finished predictions league: its podium (at least 4 players, the animal of
 * its most played family), the Chrono figé (the most points in one competition day, Paris time)
 * and the Record de ligue (beating the league's best total in one competition, set by an earlier
 * one: the first competition sets it, nobody beats it there).
 */
export function leagueTrophies(league: FinishedLeague): Trophy[] {
  const base = { season: league.season, leagueId: league.id, leagueName: league.name };
  const trophies: Trophy[] = [];

  if (league.memberIds.length >= LEAGUE_PODIUM_MIN_PLAYERS) {
    const animal = mostPlayedAnimal(league.lines);
    for (const p of ranked(league.lines, league.memberIds)) {
      const metal = podiumMetal(p.rank);
      if (metal && p.points > 0) {
        trophies.push({ ...base, userId: p.userId, kind: "league", metal, animal });
      }
    }
  }

  const days = sumBy(league.lines, (l) => competitionDay(l.eventStartsAt));
  const perDay = new Map<string, number>();
  for (const group of days.values()) {
    for (const [userId, points] of group) {
      perDay.set(userId, Math.max(perDay.get(userId) ?? 0, points));
    }
  }
  for (const userId of bestOf(perDay)) {
    const points = perDay.get(userId)!;
    trophies.push({ ...base, userId, kind: "chrono", metal: null, animal: null, points });
  }

  const byCompetition = sumBy(league.lines, (l) => l.competitionSlug ?? "");
  const order = [...league.competitions].sort(
    (a, b) => a.endsOn.localeCompare(b.endsOn) || a.slug.localeCompare(b.slug),
  );
  let record: number | null = null;
  /** Each player who beat the record, with their best total doing so. */
  const beaten = new Map<string, number>();
  for (const c of order) {
    const totals = byCompetition.get(c.slug);
    if (!totals) continue;
    const best = Math.max(0, ...totals.values());
    if (record !== null && best > record) {
      bestOf(totals).forEach((id) => beaten.set(id, Math.max(beaten.get(id) ?? 0, best)));
    }
    if (best > 0) record = Math.max(record ?? 0, best);
  }
  for (const [userId, points] of beaten) {
    trophies.push({ ...base, userId, kind: "record", metal: null, animal: null, points });
  }
  return trophies;
}

/** The frozen final standings of a Manager season (#434). */
export type FinishedManagerLeague = {
  leagueId: string;
  leagueName: string;
  /** ISO 8601: its day, Paris time, gives the season. */
  endedAt: string;
  standings: { userId: string; rank: number }[];
};

/** The Manager trophies: the hare in gold, silver or bronze for the top 3 of the standings. */
export function managerTrophies(honours: FinishedManagerLeague, cutover: SeasonCutover): Trophy[] {
  const season = seasonOf(competitionDay(honours.endedAt), cutover);
  return honours.standings.flatMap((row) => {
    const metal = podiumMetal(row.rank);
    return metal
      ? [
          {
            userId: row.userId,
            season,
            kind: "manager" as const,
            metal,
            leagueId: honours.leagueId,
            leagueName: honours.leagueName,
            animal: "lievre" as const,
          },
        ]
      : [];
  });
}

/** The final ranking of a championship game: the pentathlon (#2341), « Ma sélection » (#2344). */
export type FinishedChampionshipGame = {
  competitionId: string;
  competitionName: string;
  /** The players tied first, with points. */
  winnerIds: string[];
};

/** The fox of the combined events for the pentathlon; the hare, the mascot, for the French team. */
const CHAMPIONSHIP_ANIMAL = { pentathlon: "renard", national_team: "lievre" } as const;

/** The trophy of a championship game: in gold, for its winner or every player tied first. */
export function championshipTrophies(
  kind: keyof typeof CHAMPIONSHIP_ANIMAL,
  season: number,
  game: FinishedChampionshipGame,
): Trophy[] {
  return game.winnerIds.map((userId) => ({
    userId,
    season,
    kind,
    metal: "gold" as const,
    leagueId: game.competitionId,
    leagueName: game.competitionName,
    animal: CHAMPIONSHIP_ANIMAL[kind],
  }));
}

/** A place of a podium (#1316): its rank, its points, and its rank before the exclusion. */
export type PodiumPlace = { userId: string; rank: number; points: number; rankBefore: number };

/** The podium of a ranking before and after the admin excludes players from it (#1316). */
export type ExclusionPreview = {
  before: PodiumPlace[];
  after: PodiumPlace[];
  /** Where each excluded player stood before; null: not in that ranking. */
  excludedRanks: { userId: string; rank: number | null }[];
  /** The players of the ranking before. */
  players: number;
};

/**
 * The podium refait (#1316): the ranking of `lines` (with `memberIds`, those of a league; null:
 * every player with a line, the general ranking) without the players `excluded`. As for the
 * trophies, a player without any point is never on it.
 */
export function exclusionPodium(
  lines: TrophyLine[],
  memberIds: string[] | null,
  excluded: string[],
): ExclusionPreview {
  const before = ranked(lines, memberIds ?? []);
  const rankBefore = new Map(before.map((p) => [p.userId, p.rank]));
  const out = new Set(excluded);
  const after = ranked(
    lines.filter((l) => !out.has(l.userId)),
    (memberIds ?? []).filter((id) => !out.has(id)),
  );
  const podium = (players: typeof before) =>
    players
      .filter((p) => p.rank <= 3 && p.points > 0)
      .map((p) => ({
        userId: p.userId,
        rank: p.rank,
        points: p.points,
        rankBefore: rankBefore.get(p.userId)!,
      }));
  return {
    before: podium(before),
    after: podium(after),
    excludedRanks: excluded.map((userId) => ({ userId, rank: rankBefore.get(userId) ?? null })),
    players: before.length,
  };
}

/** The laurels of the general ranking of a season: the top 10 of its score lines. */
export function generalTrophies(season: number, lines: TrophyLine[]): Trophy[] {
  return ranked(lines).flatMap((p) => {
    const metal = generalMetal(p.rank);
    return metal && p.points > 0
      ? [
          {
            userId: p.userId,
            season,
            kind: "general" as const,
            metal,
            leagueId: null,
            leagueName: null,
            animal: null,
          },
        ]
      : [];
  });
}

/**
 * The Témoin d'or: finishing a competition ahead of the FrenchTrack account in its general
 * ranking, once a season. No account designated, or an account that did not play: nobody.
 */
export function witnessTrophies(
  season: number,
  witnessId: string | null,
  competitions: { lines: TrophyLine[] }[],
): Trophy[] {
  if (!witnessId) return [];
  const winners = new Set<string>();
  for (const c of competitions) {
    const rows = ranked(c.lines);
    const witness = rows.find((r) => r.userId === witnessId);
    if (!witness) continue;
    for (const r of rows) {
      if (r.rank < witness.rank && r.points > 0) winners.add(r.userId);
    }
  }
  return [...winners].map((userId) => ({
    userId,
    season,
    kind: "witness" as const,
    metal: null,
    leagueId: null,
    leagueName: null,
    animal: null,
  }));
}

const METALS: Metal[] = ["gold", "silver", "bronze"];

/** Gold first, then silver, bronze, and a feat (no metal) last. */
const metalRank = (m: Metal | null) => (m ? METALS.indexOf(m) : METALS.length);

/** One shelf of the showcase: a season's trophies, the finest first. */
export type TrophyShelf = { season: number; trophies: Trophy[] };

/**
 * The showcase of a player: one shelf per season, the latest first; on a shelf, the kinds in the
 * order of TROPHY_KINDS, then gold, silver, bronze, then the league's name.
 */
export function trophyShelves(trophies: Trophy[]): TrophyShelf[] {
  const seasons = [...new Set(trophies.map((t) => t.season))].sort((a, b) => b - a);
  return seasons.map((season) => ({
    season,
    trophies: trophies
      .filter((t) => t.season === season)
      .sort(
        (a, b) =>
          TROPHY_KINDS.indexOf(a.kind) - TROPHY_KINDS.indexOf(b.kind) ||
          metalRank(a.metal) - metalRank(b.metal) ||
          (a.leagueName ?? "").localeCompare(b.leagueName ?? "", "fr"),
      ),
  }));
}

/** The identity of a trophy: one per player, season, kind and league (recomputing never adds). */
export function trophyKey(t: Pick<Trophy, "userId" | "season" | "kind" | "leagueId">): string {
  return `${t.userId}|${t.season}|${t.kind}|${t.leagueId ?? ""}`;
}

/**
 * The trophies to announce after a draw (#1134): those of `after` absent from `before`, or now in
 * another metal. A trophy already there, or taken back by the draw, is not announced.
 */
export function freshTrophies(before: Trophy[], after: Trophy[]): Trophy[] {
  const held = new Set(before.map((t) => `${trophyKey(t)}|${t.metal ?? ""}`));
  const seen = new Set<string>();
  return after.filter((t) => {
    const key = `${trophyKey(t)}|${t.metal ?? ""}`;
    if (held.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A podium of a league, as its moment tells it: gold first. */
export type PodiumStep = { userId: string; metal: Metal };

/**
 * A trophy moment (#1134), in the feed of its league: `feed` says which one (predictions or
 * Manager). `key` names the fact, so that a draw run again publishes nothing new.
 */
export type TrophyMoment = {
  feed: "league" | "manager";
  leagueId: string;
  key: string;
  userId: string;
  trophy: "league" | "manager" | "chrono" | "record";
  season: number;
  animal?: Animal;
  points?: number;
  /** The whole final podium of the league, for a podium moment. */
  podium?: PodiumStep[];
  /**
   * The podium already announced changed (#1316: a player excluded from the ranking): the feed
   * says « Podium mis à jour » without naming anybody, so no podium is given.
   */
  updated?: true;
};

/**
 * The moments of the fresh trophies (#1134): one per league for its final podium (the whole
 * podium, read from `all`, the trophies of the draw), one per player for a Chrono figé or a
 * Record de ligue. The general ranking, a championship game and the Témoin d'or have no league, so no
 * moment. A podium
 * made again after its announcement (#1316) is one « Podium mis à jour » moment, naming nobody.
 */
export function trophyMoments(
  fresh: Trophy[],
  all: Trophy[],
  /** The trophies of the season before the draw: a podium they held already is an update. */
  before: Trophy[] = [],
): TrophyMoment[] {
  const moments: TrophyMoment[] = [];
  const podiums = new Set<string>();
  for (const t of fresh) {
    if (!t.leagueId) continue;
    if (t.kind === "league" || t.kind === "manager") {
      const key = `trophy:${t.season}:${t.kind}:${t.leagueId}`;
      if (podiums.has(key)) continue;
      podiums.add(key);
      const podium = all
        .filter((o) => o.kind === t.kind && o.leagueId === t.leagueId && o.season === t.season)
        .flatMap((o) => (o.metal ? [{ userId: o.userId, metal: o.metal }] : []))
        .sort(
          (a, b) => metalRank(a.metal) - metalRank(b.metal) || a.userId.localeCompare(b.userId),
        );
      const announced = before.some(
        (o) => o.kind === t.kind && o.leagueId === t.leagueId && o.season === t.season && o.metal,
      );
      moments.push({
        feed: t.kind === "manager" ? "manager" : "league",
        leagueId: t.leagueId,
        // One update per podium made again: the same podium drawn twice is announced once.
        key: announced ? `${key}:updated:${podium.map((p) => p.userId).join(",")}` : key,
        userId: podium[0]?.userId ?? t.userId,
        trophy: t.kind,
        season: t.season,
        ...(t.animal ? { animal: t.animal } : {}),
        ...(announced ? { updated: true as const } : { podium }),
      });
    } else if (t.kind === "chrono" || t.kind === "record") {
      moments.push({
        feed: "league",
        leagueId: t.leagueId,
        key: `trophy:${t.season}:${t.kind}:${t.leagueId}:${t.userId}`,
        userId: t.userId,
        trophy: t.kind,
        season: t.season,
        ...(t.points !== undefined ? { points: t.points } : {}),
      });
    }
  }
  return moments;
}
