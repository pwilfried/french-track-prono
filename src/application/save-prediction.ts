import type { MarkUnit } from "@/domain/discipline";
import { readMark, type MarkRange } from "@/domain/mark-range";
import {
  isValidPodium,
  keptMark,
  OTHER_ATHLETE,
  type Podium,
  type PodiumMarks,
} from "@/domain/podium-draft";
import type { PodiumGap } from "@/domain/podium-gap";

import { UseCaseError } from "./errors";

export type Prediction = {
  userId: string;
  eventId: string;
  podium: Podium;
  /** Present when the player predicted at least one mark. */
  marks?: PodiumMarks;
};

/** Why a save did not happen, besides success. The database decides, the use case translates. */
export type SaveOutcome =
  | "saved"
  | "locked"
  | "cancelled"
  | "round_not_ready"
  | "athlete_not_in_event"
  | "athlete_not_proposed"
  | "mark_out_of_range";

/** Port: where predictions are stored. Real adapter = Supabase, fake = in memory. */
export interface PredictionRepository {
  find(userId: string, eventId: string): Promise<Prediction | null>;
  /** The player's own predictions for the events of one competition. */
  listForCompetition(userId: string, competitionSlug: string): Promise<Prediction[]>;
  /** The holes in the podiums of the player whose session it is, on the finals still open (#3050). */
  listGaps(userId: string): Promise<PodiumGap[]>;
  /** Creates the prediction or replaces the player's previous one for this event. */
  save(prediction: Prediction): Promise<SaveOutcome>;
}

export type SavePredictionInput = {
  userId: string;
  eventId: string;
  first: string;
  second: string;
  third: string;
  /** Marks as typed ("" for none), for the athletes of the podium. */
  marks?: { first: string; second: string; third: string };
  /** How the event's discipline measures a mark; needed when a mark is typed. */
  markUnit?: MarkUnit;
  /** The plausible marks of the discipline (3:20 to 5:30 for a 1500 m); needed with the unit. */
  markRange?: MarkRange;
};

const SLOTS = ["first", "second", "third"] as const;

/**
 * The typed marks as numbers; null when none is typed; "invalid" when one cannot be read;
 * "out_of_range" when one is neither a plausible mark of the discipline nor the one in `saved`.
 */
function readMarks(
  input: SavePredictionInput,
  podium: Podium,
  saved: Prediction | null,
): PodiumMarks | null | "invalid" | "out_of_range" {
  const typed = SLOTS.map((slot) => [slot, (input.marks?.[slot] ?? "").trim()] as const);
  if (typed.every(([, text]) => text === "")) return null;
  const marks: PodiumMarks = { first: null, second: null, third: null };
  for (const [slot, text] of typed) {
    if (text === "") continue;
    // « Autre athlète » is nobody in particular: no mark to predict.
    if (!input.markUnit || !input.markRange || podium[slot] === OTHER_ATHLETE) return "invalid";
    const value = readMark(text, input.markUnit, input.markRange, keptMark(saved, podium[slot]));
    if (value === "bad_mark") return "invalid";
    if (value === "out_of_range") return "out_of_range";
    marks[slot] = value;
  }
  return marks;
}

const CODES = {
  locked: "PREDICTION_LOCKED",
  cancelled: "EVENT_CANCELLED",
  round_not_ready: "ROUND_NOT_READY",
  athlete_not_in_event: "ATHLETE_NOT_IN_EVENT",
  athlete_not_proposed: "ATHLETE_NOT_PROPOSED",
  mark_out_of_range: "MARK_OUT_OF_RANGE",
} as const;

export function savePrediction(ports: { predictions: PredictionRepository }) {
  return {
    async execute(input: SavePredictionInput): Promise<Prediction> {
      const podium: Podium = { first: input.first, second: input.second, third: input.third };
      if (!isValidPodium(podium)) throw new UseCaseError("PODIUM_INVALID");
      let marks = readMarks(input, podium, null);
      if (marks === "out_of_range") {
        // Perhaps a mark saved before the discipline got new bounds: it is kept (#2552).
        const saved = await ports.predictions.find(input.userId, input.eventId);
        marks = readMarks(input, podium, saved);
      }
      if (marks === "invalid") throw new UseCaseError("MARK_INVALID");
      if (marks === "out_of_range") throw new UseCaseError("MARK_OUT_OF_RANGE");

      const prediction: Prediction = {
        userId: input.userId,
        eventId: input.eventId,
        podium,
        ...(marks ? { marks } : {}),
      };
      const outcome = await ports.predictions.save(prediction);
      if (outcome !== "saved") throw new UseCaseError(CODES[outcome]);
      return prediction;
    },
  };
}

/** The holes in my podiums of the open finals (#3050). */
export function listMyPodiumGaps(ports: { predictions: Pick<PredictionRepository, "listGaps"> }) {
  return {
    async execute(input: { userId: string }): Promise<PodiumGap[]> {
      return ports.predictions.listGaps(input.userId);
    },
  };
}

export function getMyPrediction(ports: { predictions: PredictionRepository }) {
  return {
    async execute(input: { userId: string; eventId: string }): Promise<Prediction | null> {
      return ports.predictions.find(input.userId, input.eventId);
    },
  };
}
