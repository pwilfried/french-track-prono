import { withinTolerance, type DisciplineFamily } from "./discipline";
import { DEFAULT_JOKER_VALUES, type JokerValues, type ValuedJoker } from "./joker-values";
import { countsForMember, type MembershipPeriods } from "./league";
import { OTHER_ATHLETE } from "./podium-draft";
import { rankPlayers, totalsOf } from "./ranking";
import {
  scorePrediction,
  type EventBets,
  type FlairContext,
  type OfficialLine,
  type ScoreReason,
  type ScoringPrediction,
  type ScoringRules,
} from "./scoring";

/**
 * League jokers (#1090, decision of the owner, 22 Nov 2026): a league gets the active jokers of its
 * game when it is created; each one is played once in the whole league, on one event, and counts in
 * the league's ranking only, never in the general one.
 */
export type JokerGame = "predictions" | "manager";

/** The jokers that change the points of the prediction they are played on, on their own. */
export const LINE_JOKERS = [
  "double",
  "all_or_nothing",
  "safety_net",
  "spy",
  "outsider",
  "cocorico",
] as const;
export type LineJoker = (typeof LINE_JOKERS)[number];

/**
 * The jokers that play on the other members of the league (#1247): « Sabotage » halves the points
 * of a member on the event, « Miroir » takes the points of the leader. Computed in the league only.
 */
export const LEAGUE_EFFECT_JOKERS = ["sabotage", "mirror"] as const;

/**
 * The jokers of the prediction leagues, in the order they are shown (the order of the catalogue):
 * « Chrono » and « Cocorico » came with #1248.
 */
export const PREDICTION_JOKERS = [
  "double",
  "all_or_nothing",
  "safety_net",
  "spy",
  "outsider",
  ...LEAGUE_EFFECT_JOKERS,
  "chrono",
  "cocorico",
] as const;
export type PredictionJoker = (typeof PREDICTION_JOKERS)[number];

/** The jokers new in the game: a « NEW » tag on their card until played. */
export const NEW_JOKERS: readonly PredictionJoker[] = ["sabotage", "mirror", "chrono", "cocorico"];

/**
 * The margin of « Chrono », in the unit of the family (#1248): ±0.10 s up to the 400 m (hurdles
 * and relays included), ±1 s from the 800 m to the 1500 m, ±3 s beyond, ±5 cm in the jumps, ±30 cm
 * in the throws, ±50 points in the combined events (a proposal, the owner decides).
 */
export function chronoMargin(family: DisciplineFamily): number {
  const margins: Record<DisciplineFamily, number> = {
    sprint: 0.1,
    hurdles: 0.1,
    relay: 0.1,
    middle: 1,
    long: 3,
    horizontal_jumps: 0.05,
    vertical_jumps: 0.05,
    throws: 0.3,
    combined: 50,
  };
  return margins[family];
}

/** True when the mark put down is within the margin of the winner's: no winner's mark, no bonus. */
function chronoHit(
  mark: number | null | undefined,
  winnerMark: number | null | undefined,
  family: DisciplineFamily | undefined,
): boolean {
  if (mark == null || winnerMark == null || !family) return false;
  return withinTolerance(mark, winnerMark, chronoMargin(family));
}

/** The nationality « Cocorico » plays on. */
export const FRANCE = "FRA";

/**
 * « Cocorico » (#1248) is greyed at a national competition (it would be a Double in disguise) and
 * on an event without a French athlete entered. The database checks the same rule.
 */
export function cocoricoAllowed(event: { national: boolean; countries: readonly string[] }) {
  return !event.national && event.countries.includes(FRANCE);
}

/** « Miroir » is for the members outside the top 3 of the league when they play it. */
export const MIRROR_TOP = 3;

/**
 * « Espion » (#1518): played once this many other members of the league predicted the event,
 * never before (the trend of fewer would give their podiums away).
 */
export const SPY_MIN_OTHERS = 3;

export function isPredictionJoker(value: unknown): value is PredictionJoker {
  return PREDICTION_JOKERS.includes(value as PredictionJoker);
}

/**
 * The points of one prediction with each line joker played on it: computed with the general points.
 * A line computed before a joker existed has no points for it: it counts its general points.
 */
export type JokerPoints = Record<LineJoker, number>;

/**
 * What each joker would make of a prediction, with the `values` of its competition (#1311), rounded
 * to the nearest point. « Double »: the points times its value (×2). « Tout ou rien »: times its
 * value (×3) on a perfect podium, 0 otherwise. « Filet »: an athlete on the podium at the wrong place counts as at the right
 * place (points and odds), the perfect podium bonus only for a true one. « Espion »: no effect on
 * the points. « Outsider »: the odds points of « autre athlète » times its value (×2). « Cocorico »
 * (#1248): the right-place points (the slot and its odds) of each athlete of `french` at the right
 * place times its value (×2), never the points of an athlete a place or two off.
 */
export function jokerPoints(
  prediction: ScoringPrediction,
  official: OfficialLine[],
  rules: ScoringRules,
  context: FlairContext,
  bets?: EventBets,
  french: ReadonlySet<string> = new Set(),
  values: JokerValues = DEFAULT_JOKER_VALUES,
): JokerPoints {
  const plain = scorePrediction(prediction, official, rules, context, bets);
  const perfect = plain.reasons.some((r) => r.kind === "perfect_podium");
  const athleteOf = { 1: prediction.first, 2: prediction.second, 3: prediction.third } as const;
  const rightPlace = new Set(
    plain.reasons.flatMap((r) =>
      r.kind === "exact" && french.has(athleteOf[r.slot]) ? [r.slot] : [],
    ),
  );
  const frenchPoints = plain.reasons.reduce(
    (sum, r) =>
      r.kind === "exact" && rightPlace.has(r.slot)
        ? sum + rules.exactSlot
        : r.kind === "odds" && rightPlace.has(r.slot)
          ? sum + r.points
          : sum,
    0,
  );
  return {
    double: Math.round(plain.points * values.double),
    all_or_nothing: perfect ? Math.round(plain.points * values.all_or_nothing) : 0,
    safety_net: scorePrediction(prediction, official, rules, context, bets, { netWrongPlace: true })
      .points,
    spy: plain.points,
    outsider: scorePrediction(prediction, official, rules, context, bets, {
      otherOddsFactor: values.outsider,
    }).points,
    cocorico: Math.round(plain.points + frenchPoints * (values.cocorico - 1)),
  };
}

/**
 * The points a score line counts in a league where `joker` is played on it. A line computed before
 * the league jokers carries no joker points: it counts its general points.
 */
export function pointsWithJoker(
  line: { points: number; jokers?: Partial<JokerPoints> },
  joker: PredictionJoker | null | undefined,
): number {
  if (!joker) return line.points;
  return (
    (line.jokers as Partial<Record<PredictionJoker, number>> | undefined)?.[joker] ?? line.points
  );
}

/** A joker played by a member of a league, on one event. */
export type JokerPlay = {
  joker: PredictionJoker;
  eventId: string;
  /** « Sabotage »: the member aimed at. */
  target?: string | null;
  /** When it was put down, ISO 8601: the first sabotage on a member counts (#1247). */
  playedAt?: string;
  /** « Chrono » (#1248): the winner's mark put down, in the unit of the discipline. */
  mark?: number | null;
  /**
   * Back in the hand: a sabotage that missed (its target was hit already, or gone at the lock), a
   * chrono without the winner's mark in the results (#1248).
   */
  failed?: boolean;
};

/** Where a member stands with the jokers of a league, seen from one event. */
export type JokerHand = {
  /** The jokers not played yet, in the order of the catalogue. */
  remaining: PredictionJoker[];
  /** The jokers played, with their event. */
  used: JokerPlay[];
  /** The joker played on this event, if any. */
  onEvent: PredictionJoker | null;
  /** The member a sabotage on this event aims at (#1247). */
  onEventTarget?: string | null;
  /** The winner's mark a chrono on this event puts down (#1248). */
  onEventMark?: number | null;
  /** True when the joker on this event can still be changed or removed (before the lock, not the spy). */
  canChange: boolean;
};

/**
 * The jokers of a member in a league: the ones left and the ones played. Before the lock, the joker
 * on an event can be changed for one left, or removed; the spy cannot: it is spent once seen.
 */
export function jokerHand(
  leagueJokers: readonly PredictionJoker[],
  plays: readonly JokerPlay[],
  event?: { id: string; open: boolean },
): JokerHand {
  const kept = plays.filter((p) => !p.failed);
  const played = new Set(kept.map((p) => p.joker));
  const here = event ? kept.find((p) => p.eventId === event.id) : undefined;
  const onEvent = here?.joker ?? null;
  return {
    remaining: PREDICTION_JOKERS.filter((j) => leagueJokers.includes(j) && !played.has(j)),
    used: PREDICTION_JOKERS.flatMap((j) => kept.filter((p) => p.joker === j)),
    onEvent,
    ...(here?.target ? { onEventTarget: here.target } : {}),
    ...(here?.mark != null ? { onEventMark: here.mark } : {}),
    canChange: Boolean(event?.open) && onEvent !== "spy",
  };
}

/**
 * True when a member may play « Miroir » (#1247): at least three other members have more points
 * than them in the league's ranking. The database checks the same rule when it is put down.
 */
export function mirrorAllowed(rows: { userId: string; points: number }[], userId: string) {
  const mine = rows.find((r) => r.userId === userId)?.points ?? 0;
  return rows.filter((r) => r.userId !== userId && r.points > mine).length >= MIRROR_TOP;
}

/** A joker played in a league, by one of its members. */
export type LeaguePlay = JokerPlay & { userId: string };

/** What became of a sabotage (#1247): it hit its target, or missed and goes back to the hand. */
export type SabotageOutcome = LeaguePlay & { hit: boolean };

/** Before the lock, a played-at missing sorts last: it was never compared in the database. */
const byPlayedAt = (a: LeaguePlay, b: LeaguePlay) =>
  (a.playedAt ?? "\uffff").localeCompare(b.playedAt ?? "\uffff") ||
  (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0);

/**
 * The sabotages of one event in a league (#1247): a member takes one only, the first put down; the
 * next ones on them miss. A sabotage on oneself, or on a member not in the league at the lock
 * (`present`), misses too.
 */
export function sabotageOutcomes(
  plays: readonly LeaguePlay[],
  present: (userId: string) => boolean = () => true,
): SabotageOutcome[] {
  const hit = new Set<string>();
  return plays
    .filter((p) => p.joker === "sabotage")
    .sort(byPlayedAt)
    .map((p) => {
      const ok = !!p.target && p.target !== p.userId && present(p.target) && !hit.has(p.target);
      if (ok) hit.add(p.target!);
      return { ...p, hit: ok };
    });
}

/** « Sabotage »: the points less `percent` % (its value, 50 by default), rounded up. */
const sabotaged = (points: number, percent: number) => Math.ceil((points * (100 - percent)) / 100);

const EXAMPLE_PODIUM: OfficialLine[] = [
  { athleteId: "A", rank: 1 },
  { athleteId: "B", rank: 2 },
  { athleteId: "C", rank: 3 },
];
const EXAMPLE_ODDS: EventBets = { odds: { proposed: [], other: 8 }, tolerance: null };

/**
 * What a value makes of a simple case, for the admin who sets it (#1311): a perfect podium with
 * the joker (one French athlete on it for « Cocorico »), or the leader's for « Miroir »; for
 * « Outsider », « autre athlète » alone, the winner with odds of 8.
 */
export function jokerExample(joker: ValuedJoker, value: number, rules: ScoringRules): number {
  const nobody = { predictionCount: 0, winnerPicks: {} };
  const values = { ...DEFAULT_JOKER_VALUES, [joker]: value };
  if (joker === "outsider") {
    const other = { first: OTHER_ATHLETE, second: "Y", third: "Z" };
    const won = EXAMPLE_PODIUM.slice(0, 1);
    return jokerPoints(other, won, rules, nobody, EXAMPLE_ODDS, undefined, values).outsider;
  }
  const perfect = { first: "A", second: "B", third: "C" };
  const french = new Set(["A"]);
  const points = jokerPoints(perfect, EXAMPLE_PODIUM, rules, nobody, undefined, french, values);
  if (joker === "sabotage") return sabotaged(points.spy, value);
  if (joker === "mirror" || joker === "chrono") return points.spy + value;
  return points[joker];
}

/** A score line as the league jokers need it. */
type LeagueLine = {
  userId: string;
  pseudo: string;
  eventId: string;
  eventStartsAt: string;
  eventLockAt?: string;
  points: number;
  reasons: ScoreReason[];
  jokers?: Partial<JokerPoints>;
  /** The family of the event's discipline: the margin of « Chrono » (#1248). */
  eventFamily?: DisciplineFamily;
  /** The winner's mark in the results, in the unit of the discipline (#1248). */
  winnerMark?: number | null;
  /** The joker values of the event's competition (#1311); absent: the first ones. */
  jokerValues?: JokerValues;
};

/** The member of a league as the jokers need them: when they were in it. */
export type JokerMember = { userId: string } & MembershipPeriods;

/**
 * The points of a league's lines with its jokers (#1090, #1247). First the joker of each line on
 * its own (Double, Filet…, « Chrono » when the winner's mark is within its margin, #1248). Then, event after event in the order of their lock: the sabotages, each
 * target hit once (points cut, rounded up); then « Miroir », the points of the leader of the
 * league at the lock (its 1st on the events locked before, in the order of the league's ranking),
 * after their own joker and a sabotage, plus its bonus, the player's own podium left out. The
 * values are those of each event's competition (#1311): a later change never moves a ranking. A leader who
 * played « Miroir » too lends the points before it. `members` tells who was in the league at the
 * lock; absent: everyone.
 */
export function leaguePoints<T extends LeagueLine>(
  lines: T[],
  plays: readonly LeaguePlay[],
  members?: readonly JokerMember[],
): T[] {
  return leagueJokerEffects(lines, plays, members).lines;
}

/**
 * What a sabotage or a mirror did in the league (#1262), for its moment in the feed: a sabotage
 * that hit (the target's points before and after), one that missed, a mirror (the leader copied,
 * their points, the player's).
 */
export type JokerEffect =
  | {
      kind: "sabotage";
      userId: string;
      target: string;
      eventId: string;
      before: number;
      after: number;
    }
  | { kind: "sabotage_missed"; userId: string; target: string; eventId: string }
  | {
      kind: "mirror";
      userId: string;
      leader: string;
      eventId: string;
      leaderPoints: number;
      points: number;
    };

/** {@link leaguePoints}, with what each sabotage and mirror did on the events with points. */
export function leagueJokerEffects<T extends LeagueLine>(
  lines: T[],
  plays: readonly LeaguePlay[],
  members?: readonly JokerMember[],
): { lines: T[]; effects: JokerEffect[] } {
  const effects: JokerEffect[] = [];
  const valuesOf = (l: LeagueLine) => l.jokerValues ?? DEFAULT_JOKER_VALUES;
  if (plays.length === 0) return { lines, effects };
  const key = (userId: string, eventId: string) => `${userId}:${eventId}`;
  const playOf = new Map(plays.map((p) => [key(p.userId, p.eventId), p]));
  const out = lines.map((l) => {
    const play = playOf.get(key(l.userId, l.eventId));
    if (!play) return l;
    const bonus =
      play.joker === "chrono" && chronoHit(play.mark, l.winnerMark, l.eventFamily)
        ? valuesOf(l).chrono
        : 0;
    return { ...l, points: pointsWithJoker(l, play.joker) + bonus };
  });
  const played = plays.filter((p) => p.joker === "sabotage" || p.joker === "mirror");
  if (played.length === 0) return { lines: out, effects };

  const lockOf = (l: LeagueLine) => Date.parse(l.eventLockAt ?? l.eventStartsAt);
  const periods = members && new Map(members.map((m) => [m.userId, m]));
  const pseudoOf = new Map(out.map((l) => [l.userId, l.pseudo]));
  const events = [...new Map(out.map((l) => [l.eventId, lockOf(l)])).entries()].sort(
    (a, b) => a[1] - b[1],
  );
  for (const [eventId, lockAt] of events) {
    const onEvent = played.filter((p) => p.eventId === eventId);
    if (onEvent.length === 0) continue;
    const at = (userId: string) =>
      out.findIndex((l) => l.userId === userId && l.eventId === eventId);
    const present = (userId: string) => {
      const member = periods?.get(userId);
      return periods ? !!member && countsForMember(member, new Date(lockAt).toISOString()) : true;
    };
    for (const s of sabotageOutcomes(onEvent, present)) {
      const i = s.hit ? at(s.target!) : -1;
      if (i >= 0) {
        const before = out[i].points;
        out[i] = { ...out[i], points: sabotaged(before, valuesOf(out[i]).sabotage) };
        effects.push({
          kind: "sabotage",
          userId: s.userId,
          target: s.target!,
          eventId,
          before,
          after: out[i].points,
        });
      } else if (!s.hit && s.target) {
        effects.push({ kind: "sabotage_missed", userId: s.userId, target: s.target, eventId });
      }
    }
    const mirrors = onEvent.filter((p) => p.joker === "mirror");
    if (mirrors.length === 0) continue;
    const before = out.filter((l) => l.eventId !== "" && lockOf(l) < lockAt);
    const everyone = [...pseudoOf.keys()].map((userId) => ({ userId, points: 0, reasons: [] }));
    const ranked = rankPlayers(totalsOf([...everyone, ...before], (id) => pseudoOf.get(id) ?? ""));
    const lent = new Map(out.filter((l) => l.eventId === eventId).map((l) => [l.userId, l.points]));
    for (const m of mirrors) {
      const i = at(m.userId);
      if (i < 0) continue;
      const leader = ranked.find((r) => r.userId !== m.userId);
      const leaderPoints = leader ? (lent.get(leader.userId) ?? 0) : 0;
      const points = leaderPoints + valuesOf(out[i]).mirror;
      out[i] = { ...out[i], points, reasons: [] };
      if (leader)
        effects.push({
          kind: "mirror",
          userId: m.userId,
          leader: leader.userId,
          eventId,
          leaderPoints,
          points,
        });
    }
  }
  return { lines: out, effects };
}
