import { parseMark, type DisciplineFamily, type MarkUnit } from "./discipline";
import { DEFAULT_JOKER_VALUES, type JokerValues, type ValuedManagerJoker } from "./joker-values";
import { isCompliantTeam, type BuildRules } from "./manager-build";
import {
  ALL_MANAGER_FAMILIES,
  managerFamilyOf,
  type ManagerFamily,
  type ManagerSex,
} from "./manager-rules";
import type { ManagerCompetitionScore, ScoringLineup } from "./manager-score";

/**
 * The jokers of a Manager league (#1091, decision of the owner, 22 Nov 2026): a league gets the
 * active ones of the catalogue (game `manager`) when it is created; each player plays each one once
 * in the season, at most one per head-to-head, chosen with the lineup. Never on a bonus matchday.
 * « Record perso », « Scout » and « Transfert express » joined them in v0.34 (#1250, #1249,
 * decisions of the owner, 29 Nov 2026). « Transfert express » is the only one played away from a
 * matchday: it swaps an athlete of the team for a free one, between two head-to-heads.
 */
export const MANAGER_JOKERS = [
  "captain",
  "false_start",
  "extended_bench",
  "coaching",
  "home_advantage",
  "personal_best",
  "scout",
  "express_transfer",
] as const;
export type ManagerJoker = (typeof MANAGER_JOKERS)[number];

/** The Manager jokers new in v0.34: a « NEW » tag on their card until played. */
export const NEW_MANAGER_JOKERS: readonly ManagerJoker[] = [
  "personal_best",
  "scout",
  "express_transfer",
];

export function isManagerJoker(value: unknown): value is ManagerJoker {
  return MANAGER_JOKERS.includes(value as ManagerJoker);
}

/**
 * A joker played on a matchday, with its target. `athleteId`: the captain (a starter), the athlete
 * of the opponent hit by the false start, the 9th starter of the extended bench, the athlete coached
 * in, the starter of « Record perso »; null until chosen, and for the home advantage. `family` and
 * `discipline`: where the 9th starter or the coached athlete counts; for « Record perso », the
 * discipline of the record. `replacedId`: the starter the coaching takes out. `record`: the
 * personal best of « Record perso », frozen with the card (#1250); null when none is known.
 */
export type ManagerJokerPlay = {
  kind: ManagerJoker;
  athleteId: string | null;
  family?: ManagerFamily | null;
  discipline?: string | null;
  replacedId?: string | null;
  record?: { value: number; unit: MarkUnit } | null;
};

/**
 * The match sheet that counts once the jokers that change it are applied (#1091): the extended
 * bench adds a 9th starter, without substitute nor threshold; the coaching puts an athlete in the
 * place of a starter, in their discipline, the designated substitute kept and the threshold dropped
 * (it was in the unit of the other discipline). The athlete brought in leaves the bench if they were
 * on it; an athlete already a starter, or a play not finished, changes nothing.
 */
export function lineupWithJoker(
  lineup: ScoringLineup,
  play: ManagerJokerPlay | null,
): ScoringLineup {
  if (!play || (play.kind !== "extended_bench" && play.kind !== "coaching")) return lineup;
  const { athleteId, family, discipline } = play;
  if (!athleteId || !family || !discipline) return lineup;
  if (lineup.starters.some((s) => s.athleteId === athleteId)) return lineup;
  const bench = lineup.bench.filter((b) => b.athleteId !== athleteId);
  if (play.kind === "extended_bench") {
    const ninth = { athleteId, family, discipline, substituteId: null, threshold: null };
    return { starters: [...lineup.starters, ninth], bench };
  }
  const place = lineup.starters.findIndex((s) => s.athleteId === play.replacedId);
  if (place < 0) return lineup;
  const starters = lineup.starters.map((s, i) =>
    i === place
      ? { athleteId, family, discipline, substituteId: s.substituteId, threshold: null }
      : s,
  );
  return { starters, bench };
}

/**
 * What a joker did on a matchday, seen from one side: `by` the side itself (`me`) or its opponent.
 * `points`: what it changed in the total of the side that played it, or that suffered it for a false
 * start (negative); for the extended bench and the coaching, what the athlete brought (already in
 * the score). 0: the joker had no effect (captain replaced, false start on an athlete who did not
 * score, home advantage away).
 */
export type ManagerJokerEffect = {
  kind: ManagerJoker;
  by: "me" | "opponent";
  athleteId: string | null;
  points: number;
};

/** The total of a side once the jokers count, and how much they changed it. */
export type ManagerJokerOutcome = {
  total: number;
  /** Added to the Manager score of the matchday (negative after a false start). */
  jokers: number;
  effects: ManagerJokerEffect[];
};

type Side = { score: ManagerCompetitionScore; play: ManagerJokerPlay | null };

function lineOf(score: ManagerCompetitionScore, athleteId: string | null) {
  return athleteId ? score.athletes.find((a) => a.athleteId === athleteId) : undefined;
}

/** Whether a mark beats a record strictly: faster for a time, farther or more points otherwise. */
function beatsRecord(mark: string | null, record: { value: number; unit: MarkUnit }) {
  const value = mark === null ? null : parseMark(mark, record.unit);
  if (value === null) return false;
  return record.unit === "time" ? value < record.value : value > record.value;
}

/**
 * What a card adds to the line it multiplies, rounded down: the captain's own line (#1091), or the
 * line of the starter of « Record perso » who beat the record frozen with the card, in its
 * discipline (#1250); never a substitute's.
 */
function multipliedPoints(side: Side, values: JokerValues): number {
  const play = side.play;
  if (play?.kind !== "captain" && play?.kind !== "personal_best") return 0;
  const own = lineOf(side.score, play.athleteId);
  if (!own || own.substitution) return 0;
  const added = Math.floor(own.total * values[play.kind]) - own.total;
  if (play.kind === "captain") return added;
  const broken =
    !!play.record &&
    own.status === "ok" &&
    own.discipline === play.discipline &&
    beatsRecord(own.mark, play.record);
  return broken ? added : 0;
}

/**
 * The jokers of a head-to-head (#1091), on the Manager scores of both sides computed with
 * `lineupWithJoker`. `values`: those of the competition (#2377); absent: the first ones. In order:
 * « Capitaine » multiplies the line of a starter who counts (tables divided + bonus), as « Record
 * perso » does when the starter beats their record; « Faux départ » takes its percentage off the
 * line of the athlete of the opponent it hits, whoever they count for (starter, substitute who came
 * in, 9th starter), multiplied or not; « Avantage terrain » adds its percentage of the side's total
 * so far, at home only. Every result is rounded down. A side without a lineup scores 0 whatever the
 * jokers.
 */
export function managerDuelJokers(
  home: Side,
  away: Side,
  values: JokerValues = DEFAULT_JOKER_VALUES,
): { home: ManagerJokerOutcome; away: ManagerJokerOutcome } {
  const extras = { home: multipliedPoints(home, values), away: multipliedPoints(away, values) };

  /** What the false start of `attacker` takes from `target`, a negative number or 0. */
  const falseStart = (attacker: Side, target: Side, extra: number): number => {
    if (attacker.play?.kind !== "false_start") return 0;
    const hit = lineOf(target.score, attacker.play.athleteId);
    if (!hit) return 0;
    const multiplied = target.play?.athleteId === hit.athleteId;
    const points = hit.total + (multiplied ? extra : 0);
    return Math.floor((points * (100 - values.false_start)) / 100) - points;
  };
  const hits = {
    home: falseStart(away, home, extras.home),
    away: falseStart(home, away, extras.away),
  };

  const outcome = (side: Side, at: "home" | "away"): ManagerJokerOutcome => {
    const other = at === "home" ? away : home;
    const extra = extras[at];
    const hit = hits[at];
    const sofar = side.score.total + extra + hit;
    const advantage =
      side.play?.kind === "home_advantage" && at === "home"
        ? Math.floor((sofar * values.home_advantage) / 100)
        : 0;
    const effects: ManagerJokerEffect[] = [];
    const play = side.play;
    // « Scout » showed the opponent's lineup before the lock: nothing to tell in the points.
    if (play && play.kind !== "scout" && play.kind !== "express_transfer") {
      const athleteId = play.athleteId;
      const points =
        play.kind === "captain" || play.kind === "personal_best"
          ? extra
          : play.kind === "false_start"
            ? hits[at === "home" ? "away" : "home"]
            : play.kind === "home_advantage"
              ? advantage
              : (lineOf(side.score, athleteId)?.total ?? 0);
      effects.push({ kind: play.kind, by: "me", athleteId, points });
    }
    if (other.play?.kind === "false_start") {
      effects.push({
        kind: "false_start",
        by: "opponent",
        athleteId: other.play.athleteId,
        points: hit,
      });
    }
    if (!side.score.linedUp) return { total: 0, jokers: 0, effects };
    const jokers = extra + hit + advantage;
    return { total: side.score.total + jokers, jokers, effects };
  };

  return { home: outcome(home, "home"), away: outcome(away, "away") };
}

/** The case each value is shown on: an athlete worth 120 points, a team of 500 at home. */
export const MANAGER_JOKER_EXAMPLE = { athlete: 120, team: 500 };

/**
 * What a value makes of a simple case, for the admin who sets it (#2377): the points of the athlete
 * for the cards that aim at one, the total of the team for « Avantage terrain ».
 */
export function managerJokerExample(joker: ValuedManagerJoker, value: number): number {
  const { athlete, team } = MANAGER_JOKER_EXAMPLE;
  const values = { ...DEFAULT_JOKER_VALUES, [joker]: value };
  const side = (total: number, play: ManagerJokerPlay | null): Side => ({
    score: {
      linedUp: true,
      total,
      hungarian: total,
      bonus: 0,
      athletes: [
        {
          athleteId: "A",
          discipline: "100 m",
          mark: "10.90",
          status: "ok",
          points: total,
          bonuses: [],
          bonusPoints: 0,
          total,
        },
      ],
    },
    play,
  });
  const card: ManagerJokerPlay = {
    kind: joker,
    athleteId: joker === "home_advantage" ? null : "A",
    discipline: "100 m",
    record: { value: 11, unit: "time" },
  };
  if (joker === "false_start") {
    return managerDuelJokers(side(athlete, null), side(athlete, card), values).home.total;
  }
  const points = joker === "home_advantage" ? team : athlete;
  return managerDuelJokers(side(points, card), side(athlete, null), values).home.total;
}

/**
 * A joker played by a member of a Manager league, on the matchday of a competition; null for
 * « Transfert express », played between two matchdays.
 */
export type ManagerJokerUse = { kind: ManagerJoker; competitionId: string | null };

/** The jokers of a player in a Manager league: left, played, and the one of a matchday. */
export type ManagerJokerHand = {
  remaining: ManagerJoker[];
  used: ManagerJokerUse[];
  onMatchday: ManagerJoker | null;
};

export function managerJokerHand(
  leagueJokers: readonly ManagerJoker[],
  plays: readonly ManagerJokerUse[],
  competitionId?: string,
): ManagerJokerHand {
  const played = new Set(plays.map((p) => p.kind));
  return {
    remaining: MANAGER_JOKERS.filter((j) => leagueJokers.includes(j) && !played.has(j)),
    used: MANAGER_JOKERS.flatMap((j) => plays.filter((p) => p.kind === j)),
    onMatchday:
      plays.find((p) => p.competitionId !== null && p.competitionId === competitionId)?.kind ??
      null,
  };
}

/** A starter of the opponent's lineup, as « Scout » shows them (#1249): no price, no joker. */
export type ScoutStarter = { athleteId: string; name: string; family: ManagerFamily | null };

/**
 * What « Scout » shows of the opponent's lineup before the lock (#1249): their starters by family,
 * their names, and whether a captain is put down; never their other jokers. The state of now: the
 * opponent may still change everything until the lock.
 */
export type ScoutReport = {
  starters: ScoutStarter[];
  byFamily: Record<ManagerFamily, number>;
  captain: boolean;
};

export function scoutReport(starters: readonly ScoutStarter[], captain: boolean): ScoutReport {
  const byFamily = Object.fromEntries(
    ALL_MANAGER_FAMILIES.map((f) => [f, starters.filter((s) => s.family === f).length]),
  ) as Record<ManagerFamily, number>;
  return { starters: [...starters], byFamily, captain };
}

/** An athlete of a « Transfert express » (#1249): `price` paid for one of the team, asked if free. */
export type TransferAthlete = {
  athleteId: string;
  sex: ManagerSex;
  family: DisciplineFamily;
  price: number;
};

/** Why a « Transfert express » cannot be signed, as the database decides it too. */
export type TransferProblem = "bad_target" | "over_budget" | "team_not_compliant";

/**
 * « Transfert express » (#1249): the athlete let go gives back what was paid for them, the free
 * athlete signed costs their price. The team must stay within the budget and compliant (minimum
 * size and quotas of every family), as at the mercato. `budgetAfter`: the credits spent after the
 * swap. A team already short of its quotas keeps its composition: an athlete of the same family
 * and sex. Same rule as sign_manager_express_transfer() in the database.
 */
export function expressTransferCheck(
  rules: BuildRules & { budget: number },
  team: readonly TransferAthlete[],
  outId: string,
  incoming: TransferAthlete,
): { budgetAfter: number; problem: TransferProblem | null } {
  const spent = team.reduce((sum, a) => sum + a.price, 0);
  const out = team.find((a) => a.athleteId === outId);
  if (!out || team.some((a) => a.athleteId === incoming.athleteId)) {
    return { budgetAfter: spent, problem: "bad_target" };
  }
  const budgetAfter = spent - out.price + incoming.price;
  const families = rules.quotas.map((q) => q.family);
  const sameFamily = (a: DisciplineFamily, b: DisciplineFamily) =>
    managerFamilyOf(a, families) === managerFamilyOf(b, families);
  if (budgetAfter > rules.budget) return { budgetAfter, problem: "over_budget" };
  // A compliant team stays so; a team already short (the mercato could not fill it) keeps its
  // composition: an athlete of the same family and sex.
  const after = [...team.filter((a) => a.athleteId !== outId), incoming];
  const fits = isCompliantTeam(rules, [...team])
    ? isCompliantTeam(rules, after)
    : sameFamily(out.family, incoming.family) && out.sex === incoming.sex;
  return { budgetAfter, problem: fits ? null : "team_not_compliant" };
}
