export type Step = 1 | 2 | 3;

/** A podium being composed: athlete ids on the three steps, any of them may still be empty. */
export type PodiumDraft = { first: string | null; second: string | null; third: string | null };

/** A complete podium, ready to be saved. */
export type Podium = { first: string; second: string; third: string };

/** The marks a player predicts for the athletes of his podium (null: no mark). */
export type PodiumMarks = { first: number | null; second: number | null; third: number | null };

/**
 * The mark already saved for an athlete, on whichever step he was; null for none. New bounds do not
 * count for it (#2552); the database applies the same rule (`enforce_prediction_mark_range()`).
 */
export function keptMark(
  saved: { podium: PodiumDraft; marks?: PodiumMarks } | null,
  athleteId: string,
): number | null {
  const slot = SLOTS.find((s) => saved?.podium[s] === athleteId);
  return (slot && saved?.marks?.[slot]) ?? null;
}

const SLOTS = ["first", "second", "third"] as const;
const KEY = { 1: "first", 2: "second", 3: "third" } as const;

export function emptyDraft(): PodiumDraft {
  return { first: null, second: null, third: null };
}

export function draftFromPodium(podium: Podium): PodiumDraft {
  return { ...podium };
}

/**
 * Puts an athlete on a step. An athlete is never on two steps: if he was on another step he
 * moves (and swaps with whoever was on the target step); if he comes from outside, he replaces
 * whoever was on the target step.
 */
export function placeAthlete(draft: PodiumDraft, step: Step, athleteId: string): PodiumDraft {
  const target = KEY[step];
  const from = (Object.keys(draft) as (keyof PodiumDraft)[]).find(
    (key) => draft[key] === athleteId,
  );
  if (from === target) return draft;
  const next = { ...draft, [target]: athleteId };
  if (from) next[from] = draft[target];
  return next;
}

export function removeStep(draft: PodiumDraft, step: Step): PodiumDraft {
  return { ...draft, [KEY[step]]: null };
}

/** The draft without the athletes who can no longer be picked: their steps are empty again. */
export function keepListed(draft: PodiumDraft, listedIds: string[]): PodiumDraft {
  const kept = (id: string | null) => (id !== null && listedIds.includes(id) ? id : null);
  return { first: kept(draft.first), second: kept(draft.second), third: kept(draft.third) };
}

/** The athletes of the draft who can no longer be picked, in the order of the steps. */
export function unlisted(draft: PodiumDraft, listedIds: string[]): string[] {
  return SLOTS.flatMap((slot) => {
    const id = draft[slot];
    return id !== null && !listedIds.includes(id) ? [id] : [];
  });
}

export function isComplete(draft: PodiumDraft): boolean {
  return toPodium(draft) !== null;
}

/** The podium to save, or null while a step is empty. */
export function toPodium(draft: PodiumDraft): Podium | null {
  const { first, second, third } = draft;
  if (first === null || second === null || third === null) return null;
  return { first, second, third };
}

/** A prediction as the form holds it: the steps, and the mark typed for each of them. */
export type TypedPrediction = {
  draft: PodiumDraft;
  marks: { first: string; second: string; third: string };
};

/** Whether the prediction on screen is the one on file: same athletes, same steps, same marks. */
export function samePrediction(shown: TypedPrediction, onFile: TypedPrediction): boolean {
  return SLOTS.every(
    (slot) =>
      shown.draft[slot] === onFile.draft[slot] &&
      shown.marks[slot].trim() === onFile.marks[slot].trim(),
  );
}

/** The first empty step, where the next tapped athlete goes; null when the podium is complete. */
export function nextEmptyStep(draft: PodiumDraft): Step | null {
  if (draft.first === null) return 1;
  if (draft.second === null) return 2;
  if (draft.third === null) return 3;
  return null;
}

/** The step an athlete is on, or null. */
export function stepOf(draft: PodiumDraft, athleteId: string): Step | null {
  if (draft.first === athleteId) return 1;
  if (draft.second === athleteId) return 2;
  if (draft.third === athleteId) return 3;
  return null;
}

/** A podium can be saved when its three athletes are given and all different. */
export function isValidPodium(podium: Podium): boolean {
  const ids = [podium.first, podium.second, podium.third];
  return ids.every((id) => id.length > 0) && new Set(ids).size === 3;
}

/**
 * « Autre athlète »: with odds, a place can go to any athlete outside the proposed ones. It stands
 * in the podium like an athlete id, so it can only be on one place.
 */
export const OTHER_ATHLETE = "other";

/**
 * A podium being built, kept in the tab while the player looks at an athlete's page (#699):
 * the steps, and whether he left the picker to open an athlete.
 */
export type KeptPodium = { draft: PodiumDraft; openedAthlete: boolean };

/** Reads a kept podium back; null when it is missing, malformed or names an unknown athlete. */
export function parseKeptPodium(raw: string | null, knownIds: string[]): KeptPodium | null {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { draft, openedAthlete } = value as Record<string, unknown>;
  if (typeof draft !== "object" || draft === null) return null;
  const steps = draft as Record<string, unknown>;
  const ids = [steps.first, steps.second, steps.third];
  const known = (id: unknown): id is string | null =>
    id === null || (typeof id === "string" && knownIds.includes(id));
  if (!ids.every(known)) return null;
  const placed = ids.filter((id) => id !== null);
  if (new Set(placed).size !== placed.length) return null;
  const [first, second, third] = ids as (string | null)[];
  return {
    draft: { first, second, third },
    openedAthlete: openedAthlete === true,
  };
}
