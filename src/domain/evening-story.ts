import { share, type Place } from "./consensus";
import { DISCIPLINE_FAMILIES, type DisciplineFamily } from "./discipline";
import type { EventGender } from "./event";
import { DEFAULT_RULES } from "./scoring";

/** The four images, by their address. */
export const STORY_VISUALS = ["pronos", "podium", "defi", "bilan"] as const;
export type StoryVisual = (typeof STORY_VISUALS)[number];

/** Which figures of a final each image of one final draws. */
export const STORY_FIGURE = {
  pronos: "playersPodium",
  podium: "officialPodium",
  defi: "challenge",
} as const;

/**
 * Under this many predictions on a final, no percentage is published (#2618); under this many on
 * the whole evening, no count either (#2904).
 */
export const STORY_MIN_PREDICTIONS = 30;

export type StoryAthlete = { athleteId: string; name: string; countryCode: string };

/** An athlete of a start list: how many players put it at each place, and its rank on the podium. */
export type StoryAthleteCounts = StoryAthlete &
  Record<Place, number> & {
    rank: 1 | 2 | 3 | null;
    /** Not proposed in the odds: « autre athlète » stands for it. */
    withoutOdds: boolean;
  };

/** What is counted on a locked final, blocked and invented accounts left out. */
export type StoryCounts = {
  predictions: number;
  /** Places found, over all the predictions: up to three each. */
  exactPlaces: number;
  perfect: number;
  athletes: StoryAthleteCounts[];
  /** How many players put « autre athlète » at each place. */
  others: Record<Place, number>;
  /** The podium of FrenchTrack (athlete ids, in order) against the players already scored. */
  challenge: {
    podium: string[];
    points: number | null;
    players: number;
    beatenBy: number;
  } | null;
};

export type StoryEvent = {
  eventId: string;
  slug: string;
  discipline: string;
  gender: EventGender;
  family: DisciplineFamily;
  startsAt: string;
  lockAt: string;
};

export type StoryFinalCounts = StoryEvent & {
  locked: boolean;
  cancelled: boolean;
  /** Its result is in. */
  finished: boolean;
  /** Null while the predictions are open, and on a cancelled final. */
  counts: StoryCounts | null;
};

export type EveningCounts = {
  competitionName: string;
  /** Players with a prediction on at least one locked final. */
  players: number;
  /** In the order of the evening. */
  finals: StoryFinalCounts[];
};

/** Why an image has no figures. */
export type StoryGap =
  | { reason: "CANCELLED" }
  | { reason: "NOT_LOCKED" }
  | { reason: "TOO_FEW_PREDICTIONS"; predictions: number }
  | { reason: "NO_RESULT" }
  /** Fewer than three athletes ranked on the podium. */
  | { reason: "PODIUM_INCOMPLETE" }
  | { reason: "NO_CHALLENGE" }
  /** The result is in, the points are not computed yet. */
  | { reason: "NOT_SCORED" }
  | { reason: "FINALS_LEFT"; left: number };

export type StoryFigure<T> = ({ ready: true } & T) | { ready: false; gap: StoryGap };

export type PlayersPodium = {
  predictions: number;
  /** Most chosen first: the share of players with the athlete on their podium, and at each place. */
  athletes: (StoryAthlete & { percent: number; places: Record<Place, number> })[];
};

export type OfficialPodium = {
  /** Three athletes or more (a tie shares a rank), each with the players who had it there. */
  steps: (StoryAthlete & { rank: 1 | 2 | 3; percent: number })[];
  perfectPercent: number;
  /** The winner was chosen first by few players, as for the « coup de flair ». */
  surprise: boolean;
};

export type StoryChallenge = { podium: StoryAthlete[]; points: number; beatenPercent: number };

export type StoryFinal = StoryEvent & {
  playersPodium: StoryFigure<PlayersPodium>;
  officialPodium: StoryFigure<OfficialPodium>;
  challenge: StoryFigure<StoryChallenge>;
};

export type EveningRecap = {
  players: number;
  predictions: number;
  finals: number;
  perfectPodiums: number;
  /** The final with the most places found per prediction; null when nobody found any. */
  bestGuessed: string | null;
  families: DisciplineFamily[];
};

export type EveningStory = {
  competitionName: string;
  finals: StoryFinal[];
  /** The final each image opens on (event id); null when none is ready. */
  proposed: Record<"playersPodium" | "officialPodium" | "challenge", string | null>;
  recap: StoryFigure<EveningRecap>;
};

const PLACES: readonly Place[] = ["first", "second", "third"];
const placeOf = (rank: number): Place => PLACES[rank - 1]!;

const waiting = (gap: StoryGap): { ready: false; gap: StoryGap } => ({ ready: false, gap });
const percent = (count: number, total: number) => share(count, total).percent;
const named = ({ athleteId, name, countryCode }: StoryAthlete): StoryAthlete => ({
  athleteId,
  name,
  countryCode,
});

/** The counts of a final whose percentages can be published, else why not. */
function publishable(
  final: StoryFinalCounts,
): { ready: true; counts: StoryCounts } | { ready: false; gap: StoryGap } {
  if (final.cancelled) return waiting({ reason: "CANCELLED" });
  if (!final.locked || !final.counts) return waiting({ reason: "NOT_LOCKED" });
  const { predictions } = final.counts;
  return predictions < STORY_MIN_PREDICTIONS
    ? waiting({ reason: "TOO_FEW_PREDICTIONS", predictions })
    : { ready: true, counts: final.counts };
}

const chosen = (a: StoryAthleteCounts) => a.first + a.second + a.third;

function playersPodium(final: StoryFinalCounts): StoryFigure<PlayersPodium> {
  const open = publishable(final);
  if (!open.ready) return open;
  const { predictions, athletes } = open.counts;
  return {
    ready: true,
    predictions,
    athletes: [...athletes]
      .sort((a, b) => chosen(b) - chosen(a) || b.first - a.first)
      .map((a) => ({
        ...named(a),
        percent: percent(chosen(a), predictions),
        places: {
          first: percent(a.first, predictions),
          second: percent(a.second, predictions),
          third: percent(a.third, predictions),
        },
      })),
  };
}

/** The players who found an athlete at a place: « autre athlète » finds one without odds, as in the scoring. */
const foundAt = (a: StoryAthleteCounts, place: Place, others: StoryCounts["others"]) =>
  a[place] + (a.withoutOdds ? others[place] : 0);

/** The share of the players who had a winner first: tied winners add up, « autre athlète » once. */
function winnerShare({ athletes, others, predictions }: StoryCounts): number {
  const winners = athletes.filter((a) => a.rank === 1);
  const byName = winners.reduce((sum, a) => sum + a.first, 0);
  return (byName + (winners.some((a) => a.withoutOdds) ? others.first : 0)) / predictions;
}

function officialPodium(final: StoryFinalCounts): StoryFigure<OfficialPodium> {
  const open = publishable(final);
  if (!open.ready) return open;
  if (!final.finished) return waiting({ reason: "NO_RESULT" });
  const { predictions, athletes, others, perfect } = open.counts;
  const steps = athletes
    .flatMap((a) => {
      if (!a.rank) return [];
      const found = foundAt(a, placeOf(a.rank), others);
      return [{ ...named(a), rank: a.rank, percent: percent(found, predictions) }];
    })
    .sort((a, b) => a.rank - b.rank);
  if (steps.length < 3) return waiting({ reason: "PODIUM_INCOMPLETE" });
  return {
    ready: true,
    steps,
    perfectPercent: percent(perfect, predictions),
    surprise: winnerShare(open.counts) < DEFAULT_RULES.flairThreshold,
  };
}

function storyChallenge(final: StoryFinalCounts): StoryFigure<StoryChallenge> {
  const open = publishable(final);
  if (!open.ready) return open;
  const { challenge, athletes } = open.counts;
  if (!challenge) return waiting({ reason: "NO_CHALLENGE" });
  if (!final.finished) return waiting({ reason: "NO_RESULT" });
  const { podium, points, players, beatenBy } = challenge;
  if (points === null) return waiting({ reason: "NOT_SCORED" });
  if (players < STORY_MIN_PREDICTIONS)
    return waiting({ reason: "TOO_FEW_PREDICTIONS", predictions: players });
  return {
    ready: true,
    podium: podium.flatMap((id) => athletes.filter((a) => a.athleteId === id).map(named)),
    points,
    beatenPercent: percent(beatenBy, players),
  };
}

/** The final with the highest score, the first of the evening on a tie; null without any. */
function best(finals: StoryFinalCounts[], score: (counts: StoryCounts) => number): string | null {
  let top: { eventId: string; score: number } | null = null;
  for (const { eventId, counts } of finals) {
    if (!counts) continue;
    const value = score(counts);
    if (!top || value > top.score) top = { eventId, score: value };
  }
  return top?.eventId ?? null;
}

function eveningRecap({ finals, players }: EveningCounts): StoryFigure<EveningRecap> {
  const held = finals.filter((f) => !f.cancelled);
  if (held.length === 0) return waiting({ reason: "CANCELLED" });
  const total = (count: (counts: StoryCounts) => number) =>
    held.reduce((sum, f) => sum + (f.counts ? count(f.counts) : 0), 0);
  const predictions = total((c) => c.predictions);
  // Once every final is locked, nothing can add a prediction: say so before the results.
  if (held.every((f) => f.counts) && predictions < STORY_MIN_PREDICTIONS) {
    return waiting({ reason: "TOO_FEW_PREDICTIONS", predictions });
  }
  const left = held.filter((f) => !f.finished || !f.counts).length;
  if (left > 0) return waiting({ reason: "FINALS_LEFT", left });
  return {
    ready: true,
    players,
    predictions,
    finals: held.length,
    perfectPodiums: total((c) => c.perfect),
    bestGuessed: best(
      held.filter((f) => publishable(f).ready && f.counts!.exactPlaces > 0),
      (c) => c.exactPlaces / c.predictions,
    ),
    families: DISCIPLINE_FAMILIES.filter((family) => held.some((f) => f.family === family)),
  };
}

/** The figures of the four images of an evening (#2619), or why each one waits. */
export function eveningStory(evening: EveningCounts): EveningStory {
  const finals = evening.finals.map((final) => ({
    eventId: final.eventId,
    slug: final.slug,
    discipline: final.discipline,
    gender: final.gender,
    family: final.family,
    startsAt: final.startsAt,
    lockAt: final.lockAt,
    playersPodium: playersPodium(final),
    officialPodium: officialPodium(final),
    challenge: storyChallenge(final),
  }));
  const ready = (figure: keyof EveningStory["proposed"]) =>
    evening.finals.filter((_, i) => finals[i]![figure].ready);
  return {
    competitionName: evening.competitionName,
    finals,
    proposed: {
      playersPodium: best(ready("playersPodium"), (c) => c.predictions),
      officialPodium: best(ready("officialPodium"), (c) => -winnerShare(c)),
      challenge: best(ready("challenge"), (c) => c.predictions),
    },
    recap: eveningRecap(evening),
  };
}

/** An image as the « Stories » page shows it (#2618). */
export type StoryTile = {
  visual: StoryVisual;
  /** The final it opens on, or the one that says why it waits; null for the recap. */
  final: StoryFinal | null;
  /** The finals it can be drawn for. */
  choices: StoryFinal[];
} & ({ ready: true } | { ready: false; gap: StoryGap });

/** From the nearest to being published to the furthest. */
const GAP_ORDER: StoryGap["reason"][] = [
  "NOT_SCORED",
  "NO_RESULT",
  "PODIUM_INCOMPLETE",
  "TOO_FEW_PREDICTIONS",
  "NOT_LOCKED",
  "NO_CHALLENGE",
  "CANCELLED",
  "FINALS_LEFT",
];

/** Between two finals with the same gap: more predictions, or an earlier lock, comes first. */
function closer(a: { final: StoryFinal; gap: StoryGap }, b: { final: StoryFinal; gap: StoryGap }) {
  const byReason = GAP_ORDER.indexOf(a.gap.reason) - GAP_ORDER.indexOf(b.gap.reason);
  if (byReason !== 0) return byReason;
  if (a.gap.reason === "TOO_FEW_PREDICTIONS" && b.gap.reason === "TOO_FEW_PREDICTIONS") {
    return b.gap.predictions - a.gap.predictions;
  }
  return a.gap.reason === "NOT_LOCKED"
    ? Date.parse(a.final.lockAt) - Date.parse(b.final.lockAt)
    : 0;
}

/** No final of the evening is locked: nothing may be published yet. */
export function nothingLocked({ finals }: EveningStory): boolean {
  const reasons = finals.map(({ playersPodium: p }) => (p.ready ? null : p.gap.reason));
  return (
    reasons.includes("NOT_LOCKED") && reasons.every((r) => r === "NOT_LOCKED" || r === "CANCELLED")
  );
}

/** The final whose lock opens the evening. */
const firstToLock = (finals: StoryFinal[]) =>
  finals
    .filter(({ playersPodium: p }) => !p.ready && p.gap.reason === "NOT_LOCKED")
    .sort((a, b) => Date.parse(a.lockAt) - Date.parse(b.lockAt))[0]!;

function finalTile(story: EveningStory, visual: keyof typeof STORY_FIGURE): StoryTile {
  const figure = STORY_FIGURE[visual];
  const choices = story.finals.filter((f) => f[figure].ready);
  const proposed = choices.find((f) => f.eventId === story.proposed[figure]);
  if (proposed) return { visual, final: proposed, choices, ready: true };
  const [nearest] = story.finals
    .flatMap((final) => {
      const value = final[figure];
      return value.ready ? [] : [{ final, gap: value.gap }];
    })
    .sort(closer);
  // An evening always has a final (the port gives null otherwise), and none is ready here.
  return { visual, final: nearest!.final, choices, ready: false, gap: nearest!.gap };
}

function recapTile(story: EveningStory): StoryTile {
  const tile: { visual: StoryVisual; choices: StoryFinal[] } = { visual: "bilan", choices: [] };
  if (nothingLocked(story)) {
    const final = firstToLock(story.finals);
    return { ...tile, final, ready: false, gap: { reason: "NOT_LOCKED" } };
  }
  const { recap } = story;
  return recap.ready
    ? { ...tile, final: null, ready: true }
    : { ...tile, final: null, ready: false, gap: recap.gap };
}

/** The four images of an evening, ready or saying why they wait. */
export function storyTiles(story: EveningStory): StoryTile[] {
  return STORY_VISUALS.map((visual) =>
    visual === "bilan" ? recapTile(story) : finalTile(story, visual),
  );
}
