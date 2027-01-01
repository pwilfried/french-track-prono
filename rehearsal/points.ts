// The points of a rehearsal, worked out apart from the app: written from what the players read
// (« Comment jouer », /regles, the joker cards) and from the examples of docs/architecture.md
// (S1 to S26, J1 to J23). It never imports src/: the same mistake on both sides would hide itself.
import { hundredths } from "./marks";

/** The published values. A rehearsal that changes the scale in the back-office gives its own. */
export const PUBLISHED = {
  rightPlace: 3,
  wrongPlace: 1,
  perfectPodium: 3,
  flair: 2,
  /** « moins de 15 % des joueurs », « dès 10 pronos ». */
  flairShare: 0.15,
  flairMinPredictions: 10,
  /** The odds are multiplied by 3 in the right place, 2 one place off, 1 two places off. */
  oddsByGap: [3, 2, 1] as readonly number[],
  markInTolerance: 5,
  markInDouble: 2,
  double: 2,
  allOrNothing: 3,
  outsider: 2,
  cocorico: 2,
  sabotagePercent: 50,
  mirror: 5,
  chrono: 15,
};
export type Rules = typeof PUBLISHED;

/** « Autre athlète » on a step of the podium. */
export const OTHER = "autre";
export type Joker =
  | "double"
  | "tout ou rien"
  | "filet"
  | "espion"
  | "outsider"
  | "cocorico"
  | "chrono"
  | "sabotage"
  | "miroir";

export type Prediction = {
  /** 1st, 2nd, 3rd: a name, or « autre ». */
  podium: [string, string, string];
  /** The marks given for them, in the same order; null or absent when left empty. */
  marks?: (string | null)[];
  joker?: Joker;
  /** Sabotage: the player aimed at. Chrono: the mark given for the winner. */
  jokerFor?: string;
};

export type Final = {
  name: string;
  /** Everybody with a place, tied athletes with the same one; no line for DNS, DNF, DQ. */
  result: { athlete: string; place: number; mark?: string | null }[];
  /** The odds in force: the athletes offered, and « autre ». Absent: no odds on this final. */
  odds?: Record<string, number>;
  /** Of the discipline, in seconds, metres or points: « Quelques tolérances » in the rules. */
  tolerance?: number;
  /** The margin of the Chrono, same units. */
  chronoMargin?: number;
  /** Names of the French athletes, for the Cocorico. */
  french?: string[];
  predictions: Record<string, Prediction>;
  /** The leader of the league when the final locked, for the Miroir. */
  leagueLeader?: string;
};

export type Score = {
  /** In the general ranking: no joker there. */
  general: number;
  /** In the league, jokers counted. */
  league: number;
  /** Where the points come from, to compare with the detail the app shows. */
  detail: string[];
};

const whole = (points: number) => Math.round(points + 1e-9);

/** Only the podium counts, marks included (#2987): a 4th place is as far as a 12th. */
const podiumOf = (final: Final) => final.result.filter((l) => l.place <= 3);
const lineOf = (final: Final, athlete: string) =>
  podiumOf(final).find((l) => l.athlete === athlete);

/** What one step of the podium earns, by reason. */
function stepPoints(final: Final, prediction: Prediction, step: number, rules: Rules) {
  const picked = prediction.podium[step]!;
  const wanted = step + 1;
  const offered = (athlete: string) => athlete in (final.odds ?? {});
  let place: number | null;
  if (picked === OTHER) {
    // Stands for whoever was not offered: the closest of their places (docs/architecture.md, « Cotes
    // et perfs »: « Autre athlète » pays one or two places off too).
    const places = podiumOf(final)
      .filter((l) => !offered(l.athlete))
      .map((l) => l.place);
    const off = (p: number) => Math.abs(p - wanted);
    place = places.sort((a, b) => off(a) - off(b))[0] ?? null;
  } else {
    place = lineOf(final, picked)?.place ?? null;
  }
  const onPodium = place !== null;
  const gap = onPodium ? Math.abs(place! - wanted) : null;
  const odds = final.odds?.[picked];
  return {
    picked,
    gap,
    place: gap === null ? 0 : gap === 0 ? rules.rightPlace : rules.wrongPlace,
    odds: gap === null || odds === undefined ? 0 : whole(odds * rules.oddsByGap[gap]!),
    /** As if it had been put in the right place (Filet). */
    saved: onPodium
      ? rules.rightPlace + (odds === undefined ? 0 : whole(odds * rules.oddsByGap[0]!))
      : 0,
    mark: markPoints(final, picked, prediction.marks?.[step], rules),
  };
}

function markPoints(final: Final, picked: string, given: string | null | undefined, rules: Rules) {
  const official = hundredths(lineOf(final, picked)?.mark);
  const guess = hundredths(given);
  if (official === null || guess === null || final.tolerance === undefined) return 0;
  const gap = Math.abs(official - guess);
  const tolerance = Math.round(final.tolerance * 100);
  if (gap <= tolerance) return rules.markInTolerance;
  return gap <= 2 * tolerance ? rules.markInDouble : 0;
}

/** The points of one prediction, before what other players do to it (Sabotage, Miroir). */
export function scoreOf(final: Final, player: string, rules: Rules = PUBLISHED): Score {
  if (final.result.length === 0) throw new Error(`${final.name}: no result, no points`);
  const prediction = final.predictions[player];
  if (!prediction) return { general: 0, league: 0, detail: ["pas de prono"] };

  const steps = [0, 1, 2].map((step) => stepPoints(final, prediction, step, rules));
  const sum = (of: (s: (typeof steps)[number]) => number) => steps.reduce((n, s) => n + of(s), 0);
  const perfect = steps.every((s) => s.gap === 0);

  const everybody = Object.values(final.predictions);
  const sameWinner = everybody.filter((p) => p.podium[0] === prediction.podium[0]).length;
  const flair =
    steps[0]!.gap === 0 &&
    everybody.length >= rules.flairMinPredictions &&
    sameWinner / everybody.length < rules.flairShare;

  const bonus = (perfect ? rules.perfectPodium : 0) + (flair ? rules.flair : 0);
  const marks = sum((s) => s.mark);
  const general = sum((s) => s.place + s.odds) + marks + bonus;

  const detail = [
    ...steps.map(
      (s, i) =>
        `${i + 1}. ${s.picked} : ${s.place}${s.odds ? ` + cote ${s.odds}` : ""}${s.mark ? ` + perf ${s.mark}` : ""}`,
    ),
    ...(perfect ? [`podium parfait ${rules.perfectPodium}`] : []),
    ...(flair ? [`coup de flair ${rules.flair}`] : []),
  ];

  const inLeague = (): number => {
    switch (prediction.joker) {
      case "double":
        return whole(general * rules.double);
      case "tout ou rien":
        return perfect ? whole(general * rules.allOrNothing) : 0;
      case "filet":
        return sum((s) => s.saved) + marks + bonus;
      case "outsider":
        return whole(
          general + sum((s) => (s.picked === OTHER ? s.odds : 0)) * (rules.outsider - 1),
        );
      case "cocorico": {
        // The place and the odds of each French athlete in the right place (#1248).
        const french = steps.filter((s) => s.gap === 0 && final.french?.includes(s.picked));
        const extra = french.reduce((n, s) => n + s.place + s.odds, 0);
        return whole(general + extra * (rules.cocorico - 1));
      }
      case "chrono": {
        const winner = hundredths(final.result.find((l) => l.place === 1)?.mark);
        const guess = hundredths(prediction.jokerFor);
        const margin = Math.round((final.chronoMargin ?? 0) * 100);
        const found = winner !== null && guess !== null && Math.abs(winner - guess) <= margin;
        return general + (found ? rules.chrono : 0);
      }
      default:
        return general;
    }
  };
  const league = inLeague();
  if (prediction.joker) detail.push(`joker ${prediction.joker} : ${league} dans la ligue`);
  return { general, league, detail };
}

/** Everybody's points on a final: own joker first, then the Sabotages, then the Miroirs. */
export function scoreFinal(final: Final, rules: Rules = PUBLISHED): Record<string, Score> {
  const scores = Object.fromEntries(
    Object.keys(final.predictions).map((player) => [player, scoreOf(final, player, rules)]),
  );
  const played = Object.entries(final.predictions);
  const targets = new Set(
    played.flatMap(([player, p]) =>
      p.joker === "sabotage" && p.jokerFor && p.jokerFor !== player ? [p.jokerFor] : [],
    ),
  );
  for (const target of targets) {
    const score = scores[target];
    if (!score) continue;
    score.league = whole((score.league * (100 - rules.sabotagePercent)) / 100);
    score.detail.push(`saboté : ${score.league} dans la ligue`);
  }
  for (const [player, p] of played) {
    if (p.joker !== "miroir") continue;
    if (!final.leagueLeader) throw new Error(`${final.name}: who led the league (Miroir)?`);
    const score = scores[player]!;
    score.league = (scores[final.leagueLeader]?.league ?? 0) + rules.mirror;
    score.detail.push(`miroir de ${final.leagueLeader} : ${score.league} dans la ligue`);
  }
  return scores;
}

export type Total = { player: string; general: number; league: number };

/** An evening, or a season: the sum of the finals, best general total first. */
export function totals(finals: Final[], rules: Rules = PUBLISHED): Total[] {
  const byPlayer = new Map<string, Total>();
  for (const final of finals) {
    for (const [player, score] of Object.entries(scoreFinal(final, rules))) {
      const total = byPlayer.get(player) ?? { player, general: 0, league: 0 };
      total.general += score.general;
      total.league += score.league;
      byPlayer.set(player, total);
    }
  }
  return [...byPlayer.values()].sort(
    (a, b) => b.general - a.general || a.player.localeCompare(b.player),
  );
}
