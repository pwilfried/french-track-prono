import { share, type Place } from "./consensus";
import { DISCIPLINE_FAMILIES, type DisciplineFamily } from "./discipline";
import type { EventGender } from "./event";
import { DEFAULT_RULES } from "./scoring";

/** Under this many predictions on a final, no percentage is published (#2618). */
export const STORY_MIN_PREDICTIONS = 30;

export type StoryAthlete = { athleteId: string; name: string; countryCode: string };

/** An athlete of a start list: how many players put it at each place, and its rank on the podium. */
export type StoryAthleteCounts = StoryAthlete & Record<Place, number> & { rank: number | null };

/** What is counted on a locked final, blocked and invented accounts left out. */
export type StoryCounts = {
  predictions: number;
  /** Places found, over all the predictions: up to three each. */
  exactPlaces: number;
  perfect: number;
  athletes: StoryAthleteCounts[];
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
      .sort((a, b) => chosen(b) - chosen(a) || b.first - a.first || b.second - a.second)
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

/** The share of the players who had a winner first: tied winners add up. */
const winnerShare = ({ athletes, predictions }: StoryCounts) =>
  athletes.reduce((sum, a) => sum + (a.rank === 1 ? a.first : 0), 0) / predictions;

function officialPodium(final: StoryFinalCounts): StoryFigure<OfficialPodium> {
  const open = publishable(final);
  if (!open.ready) return open;
  if (!final.finished) return waiting({ reason: "NO_RESULT" });
  const { predictions, athletes, perfect } = open.counts;
  const steps = athletes
    .flatMap((a) =>
      a.rank === 1 || a.rank === 2 || a.rank === 3
        ? [{ ...named(a), rank: a.rank, percent: percent(a[placeOf(a.rank)], predictions) }]
        : [],
    )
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
  const left = held.filter((f) => !f.finished || !f.counts).length;
  if (left > 0) return waiting({ reason: "FINALS_LEFT", left });
  const total = (count: (counts: StoryCounts) => number) =>
    held.reduce((sum, f) => sum + (f.counts ? count(f.counts) : 0), 0);
  return {
    ready: true,
    players,
    predictions: total((c) => c.predictions),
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
